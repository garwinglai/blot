/**
 * Draws a written ad: the image model makes it whole from the writer's prompt, given the images it
 * needs, each named, and the look reads it once and has it fixed (v3 drawAd). One route for every
 * ad in every path: plain chat, a live campaign, a campaign build and regenerate.
 *
 * ⚠️ THE HTML LAYOUT ROUTE IS GONE (owner call 2026-11-19). Words set in HTML never came back
 * misspelled, but the layouts did: headlines cut by chat bubbles, white text on white, lines
 * colliding, grey bars where a screen should be. Blind, the image model beat it 7-5, and asked for a
 * designed graphic it set software ads cleanly. A misspelt word is what the look catches.
 * ⚠️ THE LOOK, ONE PER FINISHED AD (owner call 2026-11-04): drawn once with no look, the ads grade
 * fell 4.5 → 3.67, with a misspelled headline, garbled labels and floating props.
 */
import { drawAd } from "@/lib/ads/creative/v3/drawAd";

// Under the build's 4-minute lease and Vercel's 300s, with room for the upload and the save.
const RENDER_BUDGET_MS = 190000;

// An ad the owner gave to build from (referenceBrief.js): its look, never its scene or its brand.
const FOLLOW = {
  exact: "an ad to follow exactly for its layout and look only, never its people, place, objects, words, logo or product",
  like: "an ad to follow loosely for its structure and feel only, never its people, place, objects, words, logo or product",
};

/**
 * The images the image model gets, each named by what it is for. Pure.
 * person: the owner's photo is of a person (a headshot), whose likeness is kept, not a product's.
 */
export function adImages({ productUrls = [], person = false, screenUrl = null, reference = null, logoUrl = null, brandName = null }) {
  return [
    ...productUrls.map((url) => ({ url, what: person ? "the person to feature, their face and likeness exactly as they look" : "the product, to show exactly as it looks" })),
    ...(screenUrl ? [{ url: screenUrl, what: "the owner's screenshot, the one screen in the ad, shown exactly as it is" }] : []),
    ...(reference?.url ? [{ url: reference.url, what: FOLLOW[reference.mode] || FOLLOW.like, follow: true }] : []),
    ...(logoUrl ? [{ url: logoUrl, what: `the ${brandName || "brand"} logo, as it is` }] : []),
  ];
}

/**
 * @returns {Promise<{ imageResult, instruction, still: string[], log?: object }>} still: what the look
 *   still sees wrong on the ad that shipped, for the owner to be told.
 * budgetMs: the wall clock this ad gets; a chat turn has less than a build, since the writer and the
 * reply share its 300s. research: the business's facts, which the look checks the finished ad against.
 */
export async function renderV2Creative({ ad, brandName = null, logoUrl = null, productUrls = [], person = false, screenUrl = null, reference = null, research = null, ctx = null, aspectRatio = "4:5", meter = null, budgetMs = RENDER_BUDGET_MS }) {
  const refs = adImages({ productUrls, person, screenUrl, reference, logoUrl, brandName });
  const instruction = `[creative · ${ad.design.format}] ${ad.design.image_prompt}`;
  try {
    const out = await drawAd({ ad: { image_prompt: ad.design.image_prompt, on_image: ad.hook || null }, research: research || { sections: {} }, refs, ctx, aspectRatio, meter, budgetMs });
    const log = { total_s: Object.values(out.seconds).reduce((a, b) => a + b, 0), picture: out.seconds, fixed_for: out.fix || null, kept: out.kept, shipped_with: out.still?.length ? out.still : null };
    return { imageResult: { ok: true, url: out.url, width: out.width, height: out.height }, instruction, still: out.still || [], log };
  } catch (err) {
    return { imageResult: { ok: false, error: err?.message || "The picture didn't render." }, instruction, still: [] };
  }
}
