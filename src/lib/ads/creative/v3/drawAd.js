/**
 * Nano Banana Pro makes the whole ad from the writer's prompt, once.
 *
 * ⚠️ NO LOOK AND NO REDRAW (owner call 2026-10-31, step 6 of the one-agent simplification). Opus
 * used to look at every finished picture and edit or redraw it once ("I want to see the quality
 * before adding that extra step"). The words are still judged against the business's facts before
 * drawing (judgeClaims). If a check on the picture comes back, measure first what the look caught:
 * the yardstick round 6 doc lists every picture drawn with and without it.
 */
import { renderCreative } from "@/lib/ads/creative/renderCreative";

/** @returns {Promise<{ url, width, height, seconds: { draw: number } }>} */
export async function drawAd({ ad, refs = [], ctx, aspectRatio = "4:5", budgetMs = null }) {
  const t0 = Date.now();
  // Through the one door to the image model (renderCreative), which meters it to the owner and
  // renders an SVG logo to PNG before the model sees it (rasterizeForModel).
  const drawn = await renderCreative({
    intent: "ad", approvedPrompt: ad.image_prompt, imageUrls: refs.map((r) => r.url), aspectRatio, needsText: true, ctx,
    ...(budgetMs && { timeoutMs: budgetMs }),
  });
  if (!drawn.ok) throw new Error(drawn.error);
  return { url: drawn.url, width: drawn.width || null, height: drawn.height || null, seconds: { draw: Math.round((Date.now() - t0) / 1000) } };
}
