import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { editImage, upscaleImage, removeBackground, uploadToFal } from "@/services/fal";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCanvasEditInstruction } from "@/lib/ads/creative/buildCanvasEditInstruction";
import { directCanvasEdit, REFERENCE_NOTE } from "@/lib/ai/agents/blot/imageTools/directCanvasEdit";
import { recomposeInstruction, MODEL_ASPECTS } from "@/lib/ads/creative/reframe";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterForLLM } from "@/lib/billing/credits";

/**
 * POST /api/canvas/edit — apply an AI edit to the image.
 * Body: { imageUrl, prompt?, action?, ratio?, referenceImageUrl? }.
 *   - referenceImageUrl → a second image the user attached in the canvas panel
 *     (a style to match, a product to place). It goes to the model AFTER the
 *     source, so image_urls[0] stays the picture being edited, and it is only
 *     ever a reference — the note below keeps it from being pasted in wholesale.
 *   - action ("upscale" | "remove_bg") → a one-tap direct op that ignores the
 *     prompt and runs a dedicated model (clarity-upscaler / birefnet). These are
 *     NOT achievable via the nano-banana prompt path, so they route here.
 *   - action "reshape" + ratio → change the SHAPE of the frame. Its own branch
 *     because it is the one op whose entire point is that the framing changes,
 *     which is the opposite of what every other path here promises the model.
 *   - prompt → whole-image instruction edit (nano-banana). The model localizes
 *     the change from the instruction itself; this is the single edit path (no
 *     masks / region tools — they fought the model more than they helped).
 * Returns { imageUrl, model } of the result.
 */

export const maxDuration = 300;

const RESHAPE_TIMEOUT_MS = 120_000;
const RESHAPE_MAX_RETRIES = 1;

export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  // Every branch here is a paid Fal call (edit, upscale, background removal).
  // Background removal is the cheapest thing we sell and is loopable from a
  // button, which is exactly why usdToCredits keeps a 1-credit floor for it.
  const gate = await spendGate(user, supabase);
  if (gate) return gate;

  try {
    let { imageUrl, prompt, action, ratio, referenceImageUrl } = await request.json();
    if (!imageUrl) {
      return NextResponse.json({ error: "An image is required." }, { status: 400 });
    }
    if (!action && !prompt?.trim()) {
      return NextResponse.json({ error: "An instruction is required." }, { status: 400 });
    }

    // Fal can't fetch data URLs — upload any inline image to Fal storage.
    if (imageUrl.startsWith("data:")) imageUrl = await uploadToFal(imageUrl);
    // The reference only means anything on the prompt path: upscale and
    // remove_bg run single-image models that would ignore it.
    const reference = !action && typeof referenceImageUrl === "string" && referenceImageUrl.trim()
      ? (referenceImageUrl.startsWith("data:") ? await uploadToFal(referenceImageUrl) : referenceImageUrl)
      : null;

    const meter = { userId: user.id, supabase, action: "image" };

    let result;
    let instruction = null;
    if (action === "reshape") {
      // Reshape is NOT an instruction edit and must not be treated as one.
      //
      // It used to be: the client padded the image out to the target ratio with
      // flat gray, then sent a paragraph explaining the gray as an ordinary
      // `prompt`. That put it through the art director below, which cannot tell a
      // reshape from any other edit — so it rewrote the paragraph and, reading it
      // as a targeted change, appended the preserve lock: "same framing", on the
      // one job whose entire point is changing the framing. The results came back
      // with a hard seam where the padding started, the original's own headline
      // stranded mid-frame, and props duplicated into the new space.
      //
      // The model renders the target ratio natively, so the whole job is the
      // untouched source plus one fixed instruction.
      //
      // recompose, NOT reframe: this is a person who asked for a 9:16, so they
      // get an ad laid out for 9:16 — elements rescaled and repositioned, text
      // moved into the new shape. The locked reframe the approved-ad placement
      // variants use would keep the square composition and hand back a square ad
      // marooned in a tall frame. That lock is right for the automated path
      // (nobody is watching it) and wrong here (they are, and they have undo).
      if (!MODEL_ASPECTS.includes(ratio)) {
        return NextResponse.json(
          { error: `ratio must be one of: ${MODEL_ASPECTS.join(", ")}` },
          { status: 400 },
        );
      }
      instruction = recomposeInstruction(ratio);
      // Same budget the placement-variant reframe runs on: repainting a whole
      // frame at a new shape regularly outlasts the 60s default, and retrying a
      // slow one is how a reshape that was going to land turns into an error.
      result = await editImage({
        imageUrls: [imageUrl],
        instruction,
        aspectRatio: ratio,
        timeoutMs: RESHAPE_TIMEOUT_MS,
        maxRetries: RESHAPE_MAX_RETRIES,
        meter,
      });
    } else if (action === "upscale") {
      result = await upscaleImage({ imageUrl, meter });
      if (result.ok) result.model = "Clarity Upscaler";
    } else if (action === "remove_bg") {
      // removeBackground returns a URL string or null (load-bearing contract).
      const url = await removeBackground(imageUrl, { meter });
      result = url
        ? { ok: true, url, model: "BiRefNet" }
        : { ok: false, error: "Couldn't remove the background.", suggestion: "Try again in a moment." };
    } else {
      // Whole-image instruction edit. A model that can SEE the open image decides
      // both things that matter here: whether this is a surgical change (leave
      // everything alone) or a styling one (design it properly), and if styling,
      // which treatment fits this particular picture.
      //
      // It replaces a keyword match plus a fixed brand paragraph, which got the
      // palette right and everything else wrong — "add text, buy 3 get 1 free"
      // came back as bare type across the middle of an ad whose own headline sat
      // on staggered highlight blocks. A regex can't tell "add a headline" from
      // "make the headline bigger", and a fixed paragraph can't see where the
      // negative space is.
      //
      // The template stays as the fallback, so a slow or failed call degrades to
      // the previous behavior rather than to no edit.
      const brand = await buildBrandKit(supabase, user.id).catch(() => null);
      const directed = await runWithUsageMeter(
        meterForLLM({ userId: user.id, supabase }, "creative"),
        () => directCanvasEdit({ prompt, imageUrl, referenceImageUrl: reference, brand }),
      );
      // The reference rule is appended deterministically, same reason the
      // preserve lock is: without it the model treats the second image as
      // something to collage in, and the edit comes back with the reference's
      // background, framing, or text dragged along with the one thing the user
      // actually wanted from it.
      const written = directed?.instruction || buildCanvasEditInstruction({ prompt, brand });
      result = await editImage({
        imageUrls: reference ? [imageUrl, reference] : [imageUrl],
        instruction: reference ? `${written} ${REFERENCE_NOTE}` : written,
        meter,
      });
    }

    if (!result.ok) {
      const status = result.outOfCredits ? 402 : 502;
      return NextResponse.json(
        { error: result.error, suggestion: result.suggestion, outOfCredits: result.outOfCredits },
        { status }
      );
    }
    // Report which engine ran so the UI can show it in image details. The
    // instruction rides along for a reshape (and only a reshape): there is no
    // user prompt behind that image, so what the model was actually told is the
    // only honest answer to "where did this come from".
    const model = result.model || "Nano Banana";
    return NextResponse.json({ imageUrl: result.url, model, ...(instruction ? { instruction } : {}) });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Failed to apply edit" }, { status: 500 });
  }
}
