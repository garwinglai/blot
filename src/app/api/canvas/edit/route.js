import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { spendGate } from "@/lib/billing/creditGate";
import { editImage, upscaleImage, removeBackground, uploadToFal } from "@/services/fal";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCanvasEditInstruction } from "@/lib/ads/creative/buildCanvasEditInstruction";
import { directCanvasEdit, referenceNote, markNote } from "@/lib/ai/agents/blot/imageTools/directCanvasEdit";
import { recomposeInstruction, MODEL_ASPECTS } from "@/lib/ads/creative/reframe";
import { AD_IMAGE_RESOLUTION } from "@/lib/ads/creative/aspectRatio";
import { describeMarkedArea } from "@/lib/ads/creative/describeMarkedArea";
import { pasteBackEdit } from "@/services/canvas/pasteBackEdit";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterForLLM } from "@/lib/billing/credits";

/**
 * POST /api/canvas/edit — apply an AI edit to the image.
 * Body: { imageUrl, prompt?, action?, ratio?, referenceImageUrl?, markedImageUrl?, markBox?, maskImageUrl? }.
 *   - markedImageUrl + markBox → the user brushed the area to change. The marked
 *     copy (same picture, pink highlight over that area) goes to the model as the
 *     SECOND image, and markBox (fractions 0..1) becomes words for where it is.
 *     Same model as every prompt edit, not a masked inpaint: the masked path
 *     (flux fill) was removed in 0caf94a6 because a weaker model with a mask lost
 *     to nano-banana without one. Here the strong model keeps the job and the
 *     mark only points. maskImageUrl (the stroke as a PNG) then makes it a
 *     promise: pasteBackEdit keeps only the edit that touches the mark and
 *     puts it on the original, so nothing else moves and nothing shrinks.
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
 *     the change from the instruction itself, or from the brush mark above.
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
    let { imageUrl, prompt, action, ratio, referenceImageUrl, markedImageUrl, markBox, maskImageUrl } = await request.json();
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

    // The brush mark, like the reference, only means anything on the prompt path.
    const marked = !action && typeof markedImageUrl === "string" && markedImageUrl.trim()
      ? (markedImageUrl.startsWith("data:") ? await uploadToFal(markedImageUrl) : markedImageUrl)
      : null;
    const markedWhere = marked ? describeMarkedArea(markBox) : null;

    const meter = { userId: user.id, supabase, action: "image" };

    let result;
    let instruction = null;
    if (action === "reshape") {
      // Reshape is NOT an instruction edit and must not be routed through the
      // prompt rewriter below, which assumes the framing stays fixed and would
      // lock it against the very resize being asked for. ⚠️ Never gray-pad the
      // image and describe the pad in a prompt instead — the model renders the
      // target ratio natively, so the whole job is the untouched source plus one
      // fixed instruction.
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
        resolution: AD_IMAGE_RESOLUTION,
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
      // which treatment fits this particular picture — a keyword match and a fixed
      // template can't tell those apart or find the negative space themselves.
      //
      // The template stays as the fallback, so a slow or failed call degrades to a
      // plain edit rather than to no edit at all.
      const brand = await buildBrandKit(supabase, user.id).catch(() => null);
      const directed = await runWithUsageMeter(
        meterForLLM({ userId: user.id, supabase }, "creative"),
        () => directCanvasEdit({ prompt, imageUrl, markedImageUrl: marked, markedWhere, referenceImageUrl: reference, brand }),
      );
      // The reference rule is appended deterministically, same reason the
      // preserve lock is: without it the model treats the second image as
      // something to collage in, and the edit comes back with the reference's
      // background, framing, or text dragged along with the one thing the user
      // actually wanted from it.
      // Image order is fixed: the picture, then the marked copy, then the
      // reference. The notes name each slot, so they must agree with it.
      const written = directed?.instruction || buildCanvasEditInstruction({ prompt, brand });
      const notes = [marked ? markNote(markedWhere) : null, reference ? referenceNote(marked ? "third" : "second") : null];
      result = await editImage({
        imageUrls: [imageUrl, marked, reference].filter(Boolean),
        instruction: [written, ...notes].filter(Boolean).join(" "),
        meter,
        // Same size every ad is drawn at. Unset, Nano Banana drew at 1K, so each edit
        // halved the picture (1856x2304 in, 928x1152 out) and an edited ad fell under
        // Meta's 1080x1350.
        resolution: AD_IMAGE_RESOLUTION,
      });
      if (result.ok && marked && maskImageUrl) {
        const pasted = await pasteBackEdit({ supabase, userId: user.id, sourceUrl: imageUrl, resultUrl: result.url, maskDataUrl: maskImageUrl });
        if (pasted) {
          console.info(`[canvas/edit] brushed edit pasted back, ${Math.round(pasted.coverage * 100)}% of the frame`);
          result = { ...result, url: pasted.url };
        }
      }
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
