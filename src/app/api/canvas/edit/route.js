import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { editImage, upscaleImage, removeBackground, uploadToFal } from "@/services/fal";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCanvasEditInstruction } from "@/lib/ads/creative/buildCanvasEditInstruction";

/**
 * POST /api/canvas/edit — apply an AI edit to the image.
 * Body: { imageUrl, prompt?, action? }.
 *   - action ("upscale" | "remove_bg") → a one-tap direct op that ignores the
 *     prompt and runs a dedicated model (clarity-upscaler / birefnet). These are
 *     NOT achievable via the nano-banana prompt path, so they route here.
 *   - prompt → whole-image instruction edit (nano-banana). The model localizes
 *     the change from the instruction itself; this is the single edit path (no
 *     masks / region tools — they fought the model more than they helped).
 * Returns { imageUrl, model } of the result.
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  try {
    let { imageUrl, prompt, action } = await request.json();
    if (!imageUrl) {
      return NextResponse.json({ error: "An image is required." }, { status: 400 });
    }
    if (!action && !prompt?.trim()) {
      return NextResponse.json({ error: "An instruction is required." }, { status: 400 });
    }

    // Fal can't fetch data URLs — upload any inline image to Fal storage.
    if (imageUrl.startsWith("data:")) imageUrl = await uploadToFal(imageUrl);

    const meter = { userId: user.id, supabase, action: "image" };

    let result;
    if (action === "upscale") {
      result = await upscaleImage({ imageUrl, meter });
      if (result.ok) result.model = "Clarity Upscaler";
    } else if (action === "remove_bg") {
      // removeBackground returns a URL string or null (load-bearing contract).
      const url = await removeBackground(imageUrl, { meter });
      result = url
        ? { ok: true, url, model: "BiRefNet" }
        : { ok: false, error: "Couldn't remove the background.", suggestion: "Try again in a moment." };
    } else {
      // Whole-image instruction edit. nano-banana preserves the subject from the
      // source image and localizes the change from the instruction, so most asks
      // still go through verbatim — a "keep everything else identical" anchor
      // fights scene swaps and muddies results.
      //
      // The exception is an ask about TEXT or COLOUR, where the brand IS the
      // subject. "Add a headline that says 50% off" used to come back in whatever
      // black sans-serif the model liked, on an ad whose every other element came
      // out of the art director in the brand's own palette. The brand kit is only
      // fetched when it will actually be used.
      const needsBrand = /\b(text|headline|caption|title|copy|word|say|write|label|banner|sticker|badge|type|font|cta|button|tagline|colou?r|palette|brand)\b/i.test(prompt || "");
      const brand = needsBrand ? await buildBrandKit(supabase, user.id).catch(() => null) : null;
      result = await editImage({
        imageUrls: [imageUrl],
        instruction: buildCanvasEditInstruction({ prompt, brand }),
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
    // Report which engine ran so the UI can show it in image details.
    const model = result.model || "Nano Banana";
    return NextResponse.json({ imageUrl: result.url, model });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Failed to apply edit" }, { status: 500 });
  }
}
