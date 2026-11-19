/**
 * Draws a creative v2 ad by the route its concept chose.
 *
 *   photo    → the image model makes the photograph with no words in it, then code sets the
 *              words over it.
 *   designed → Blot lays the whole ad out as HTML and code renders it: chats, screens,
 *              comparisons, charts and numbers, where every letter must be real type. A
 *              layout that shows something real gets its photograph made first.
 *
 * ⚠️ THE IMAGE MODEL NEVER DRAWS LETTERS ON THIS ROAD. Words set in HTML cannot come back
 * misspelled, and the owner's approved words are the ones that run. A layout is rewritten once,
 * with its measured faults (htmlToPng) or, when it measures clean, a look at the finished ad (reviewAd).
 *
 * ⚠️ THE LOOK IS BACK, ONE PER FINISHED AD (owner call 2026-11-04). Step 6 drew every ad once to see
 * the raw quality; the ads grade fell 4.5 → 3.67, and a one-agent test (2026-11-03) shipped a
 * misspelled headline, garbled labels and floating props, which is what a look catches. The
 * layout review (reviewAd) and the picture build's look (drawAd) came back; the defect check on a
 * layout's raw photograph did not, since the review sees that photograph in the finished ad.
 */
import { logoPlacedTwice } from "./inventedOnCanvas";
import { measureImageRatio } from "@/lib/ads/creative/measureImageRatio";

/** "landscape", "portrait" or "square" from a "w:h" ratio, or null. Pure. */
export function shapeOf(ratio) {
  const [w, h] = String(ratio || "").split(":").map(Number);
  if (!w || !h) return null;
  return w / h > 1.15 ? "landscape" : w / h < 0.87 ? "portrait" : "square";
}
import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { AD_IMAGE_RESOLUTION } from "@/lib/ads/creative/aspectRatio";
import { uploadToFal } from "@/services/fal/upload";
import { writeAdHtml } from "./writeAdHtml";
import { htmlToPng } from "./htmlToPng";
import { warmBrowser } from "./browser";
import { logoTone } from "./inspectRender";
import { reviewAd } from "./reviewAd";
import { onceMoreOnReset } from "./onceMoreOnReset";
import { DEVICE } from "../reference/referenceBrief";
import { drawAd } from "@/lib/ads/creative/v3/drawAd";

const SIZES = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920] };
const PHOTO_TIMEOUT_MS = 120000;
// Under the build's 4-minute lease and Vercel's 300s, with room for the upload and the save.
const RENDER_BUDGET_MS = 190000;
const REVIEW_MS = 45000;

const bare = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9']+/g, " ").trim();
/** Whether text uses any five words in a row from a customer quote. Pure. */
export function usesCustomerWords(text, quotes) {
  const t = ` ${bare(text)} `;
  return quotes.some((q) => { const w = bare(q).split(" "); return w.slice(0, -4).some((_, i) => t.includes(` ${w.slice(i, i + 5).join(" ")} `)); });
}

export const sizeFor = (aspectRatio) => {
  const [width, height] = SIZES[aspectRatio] || SIZES["4:5"];
  return { width, height };
};

// ⚠️ A SCREEN IN A PHOTOGRAPH IS SWITCHED OFF (live test 2026-10-02): asked for a desk with a
// phone showing Blot's morning review, the image model painted clip-art icons on the phone. What a
// screen says is built by the layout, where its words come out real.

export function photoPrompt(ad, withProduct, person = false) {
  // A person's photo (a headshot the owner gave) keeps their face and likeness, not a product's.
  const lead = !withProduct ? "" : person ? "Feature the person from the reference image, their face and likeness exactly as they look. " : "Use the product from the reference image exactly as it looks. ";
  const photo = ad.design.photo || ad.design.picture;
  // ⚠️ THE LOOK IS THE IDEA'S OWN PHOTO LINE, NOTHING APPENDED (owner dogfood 2026-11-18). A tail asking
  // for "the small imperfections of the moment" was taken literally: floating dust, a light leak,
  // scuffed product, grimy walls and HDR contrast, which read as more AI, not less. A named flaw
  // summons it (feedback 2026-09); only what code must guarantee is added here.
  const screens = DEVICE.test(photo) ? " Every screen in it is switched off and dark." : "";
  return `${lead}${photo}${screens} No text, words or logos anywhere.`;
}

export async function photoFor({ ad, brand, productUrls, ctx, aspectRatio, meter, person = false }) {
  const prompt = photoPrompt(ad, productUrls.length > 0, person);
  // The words and the mark are set over this photograph afterwards, in code.
  const result = await renderCreative({ intent: "scene", approvedPrompt: prompt, imageUrls: productUrls, ctx, model: ctx?.imageModel, aspectRatio, needsText: false, timeoutMs: PHOTO_TIMEOUT_MS, maxRetries: 1, resolution: AD_IMAGE_RESOLUTION });
  return { result, prompt };
}

/** @returns {Promise<{ imageResult, instruction, overflow: string[] }>} same shape generateOneCreative returns */
// budgetMs: the wall clock this ad gets. A chat turn has less than a build, since the writer and
// the reply share its 300s.
// reference: an ad the owner gave to build from ({ url, mode: "exact" | "like" }); screenUrl: their
// screenshot, placed inside a drawn phone or screen as the real image (migration item 4).
// photoIn: a photograph already made for this ad (a carousel makes every card's at once); card and
// setLook: which card of a carousel this is, and card 1's drawing for the cards after it.
// research: the business's facts, which the look at a picture build checks the finished ad against.
export async function renderV2Creative({ ad, brand, logoUrl = null, productUrls = [], facts = [], quotes = null, ctx = null, aspectRatio = "4:5", meter = null, budgetMs = RENDER_BUDGET_MS, reference = null, screenUrl = null, person = false, photoIn = null, card = null, setLook = null, research = null }) {
  const { width, height } = sizeFor(aspectRatio);
  // ⚠️ A PICTURE BUILD IS DRAWN WHOLE BY THE IMAGE MODEL, THE SAME WAY IN EVERY PATH (owner call
  // 2026-10-11). An ad the owner gave to copy, or a carousel card, is still laid out here.
  if (ad.design.build === "picture" && ad.design.image_prompt && !reference && !card) {
    return drawPictureBuild({ ad, brand, logoUrl, productUrls, screenUrl, research, ctx, aspectRatio, meter, budgetMs });
  }
  // Any ad that shows something real gets a photograph, whether it fills the frame or sits in a
  // layout (a comparison, a before and after). Drawing real things in HTML shipped blank boxes.
  const wantsPhoto = ad.design.render === "photo" || Boolean(ad.design.photo);
  const startedAt = Date.now();
  const left = () => budgetMs - (Date.now() - startedAt);
  // The browser starts while the photograph and layout are made: a cold launch (on Vercel, unpacking
  // Chromium first) was 7s or more of the first draw, measured 2026-10-10.
  warmBrowser();

  const [tone, screenShape] = await Promise.all([
    logoUrl ? logoTone(logoUrl) : null,
    screenUrl ? measureImageRatio(screenUrl).then(shapeOf) : null,
  ]);
  // The only figures this ad may show: its own words, already checked against the business's facts,
  // and those facts themselves (the product's price, the offer), so a true "$98" is never pulled.
  const allowed = [ad.hook, ad.design.picture, ad.headline, ad.primary_text, ad.description, ad.draft?.headline, ad.draft?.primary_text, ad.draft?.description, ...facts].filter(Boolean);
  // ⚠️ THE QUOTES GO TO THE LAYOUT ONLY WHEN THE IDEA QUOTES SOMEONE (owner call 2026-10-01). Handed
  // the list on every ad, the writer added a review to demo ads that never asked for one. The checks
  // still read the full list, so a quote the layout adds anyway is still held to the real words.
  // A real quote, not quote marks: a picture puts its drawn screen's words in marks too (round 14).
  const ideaQuotes = Array.isArray(quotes) && usesCustomerWords(`${ad.hook || ""} ${ad.design.picture || ""}`, quotes);
  const quotesForLayout = !Array.isArray(quotes) ? null : ideaQuotes ? quotes : [];
  const writeHtml = (faults) => writeAdHtml({ ad, brand, width, height, hasLogo: Boolean(logoUrl), logoTone: tone, hasPhoto: wantsPhoto, hasProduct: productUrls.length > 0, quotes: quotesForLayout, overflow: faults, reference, hasScreen: Boolean(screenUrl), screenShape, card, setLook });

  const writeStart = Date.now();
  let firstWriteMs = 0;
  let photoMs = 0;
  // ⚠️ THE PHOTOGRAPH AND THE FIRST LAYOUT ARE MADE AT ONCE (2026-10-10). The layout writer never sees
  // the photograph, only that there is one at PHOTO_URL, so waiting for it cost the whole image call
  // (20-60s) on every photo ad. A failed photograph throws the layout away.
  const [photo, firstHtml] = await Promise.all([
    wantsPhoto ? Promise.resolve(photoIn || onceMoreOnReset(() => photoFor({ ad, brand, productUrls, ctx, aspectRatio, meter, person }))).then((p) => { photoMs = Date.now() - writeStart; return p; }) : null,
    writeHtml([]).then((html) => { firstWriteMs = Date.now() - writeStart; return html; }),
  ]);
  if (photo && (!photo.result?.ok || !photo.result.url)) return { imageResult: photo.result, instruction: photo.prompt, overflow: [] };

  const draw = async (faults, written = null) => {
    const html = written || await writeHtml(faults);
    const filled = html.replaceAll("PHOTO_URL", photo?.result.url || "").replaceAll("PRODUCT_URL", productUrls[0] || "").replaceAll("LOGO_URL", logoUrl || "").replaceAll("SCREEN_URL", screenUrl || "");
    // The idea's own words, so words the layout adds can be counted (addedWordsOnCanvas).
    const idea = [ad.hook, ad.design.picture, brand?.name].filter(Boolean).join(" ");
    const shot = await htmlToPng(filled, { width, height, logoUrl, allowed, quotes, idea, words: ad.hook || null, brandName: brand?.name || null, screenUrl });
    return { html, ...shot, overflow: [...shot.overflow, ...logoPlacedTwice(html)] };
  };

  /**
   * Draw, look, redraw. The measured faults come first; a layout that measures clean is then
   * looked at as a finished ad (reviewAd), once. Either kind of fault goes back to the writer.
   * A measured fault (text off the frame, a broken image, an invented number) is a defect rather
   * than a matter of taste, so it earns one more redraw, carrying every fault seen so far so the
   * writer does not trade one break for another (smoke render 2026-09-30: "One shoe." off the
   * bottom, then "Weekend" off the right). At most four layouts and one look; the draw with the
   * fewest measured faults ships. Four, not three: test set round 7 (2026-10-01) shipped 3 of 24
   * ads with a measured break still on them (a price off the frame, a drawn button) after two.
   */
  // ⚠️ ONE AD HAS A WALL-CLOCK BUDGET (dogfood 2026-10-02). A build heartbeats only between ads and
  // is taken over after LEASE_TTL_MS (4 min) of quiet, and a Vercel run ends at 300s. Four layouts
  // at 2-3 minutes each kept an ad past both: every run was declared dead mid-ad and restarted from
  // scratch, so nothing was ever saved. Past the budget the best draw so far ships.
  const renderStart = Date.now();
  let drawn = await draw([], firstHtml);
  let best = drawn;
  // What one more layout costs: the first one's write plus its render, never the photograph's time.
  let lastDrawMs = firstWriteMs + (Date.now() - renderStart);
  const seen = [...drawn.overflow];
  const faults = drawn.overflow.length ? drawn.overflow : left() > REVIEW_MS ? await reviewAd({ png: drawn.png, ad, brand, quotes, meter }) : [];
  // Why each redraw happened, for the render log: the first is for what was measured or what the
  // review saw, the rest for every measured fault so far.
  const redrawsFor = [];
  // What the review still sees on the draw that ships, said to the owner like a measured fault.
  let reviewLeft = [];
  for (let redraws = 0; faults.length && redraws < 3; redraws += 1) {
    // A clean draw is already in hand (only the review's redraw broke): it ships as it is.
    if (redraws === 1 && !best.overflow.length) break;
    // Another layout has to fit in what is left, or the best one so far ships.
    if (left() < lastDrawMs) break;
    const byReview = redraws === 0 && !best.overflow.length;
    const t = Date.now();
    redrawsFor.push({ by: byReview ? "review" : "measured", faults: redraws === 0 ? faults : [...new Set(seen)] });
    drawn = await draw(redraws === 0 ? faults : [...new Set(seen)]);
    lastDrawMs = Date.now() - t;
    seen.push(...drawn.overflow);
    // ⚠️ THE REVIEW'S REDRAW IS LOOKED AT TOO, AND THE BETTER ONE SHIPS (dogfood 2026-10-26). It was
    // only measured, and a tie went to it unseen: Harbor's review caught one overlapping line, and the
    // redraw it asked for shipped with a clipped headline and a line over a card. Same rule as a
    // picture build's fix (drawAd): unseen, or no better, the first ships.
    if (byReview) {
      const after = !drawn.overflow.length && left() > REVIEW_MS ? await reviewAd({ png: drawn.png, ad, brand, quotes, meter }) : null;
      if (after && after.length < faults.length) { best = drawn; reviewLeft = after; } else reviewLeft = faults;
      break;
    }
    if (drawn.overflow.length <= best.overflow.length) best = drawn;
    if (!drawn.overflow.length) break;
  }
  // A review with no time left to redraw for: the first ships, and what it saw is said.
  if (!redrawsFor.length && !best.overflow.length) reviewLeft = faults;
  const { html, png } = best;
  const overflow = [...best.overflow, ...reviewLeft];

  const url = await onceMoreOnReset(() => uploadToFal(new Blob([png], { type: "image/png" })));
  // What made this picture, so the owner can read why it looks the way it does.
  const instruction = [`[creative v2 · ${ad.design.render} · ${ad.design.format}] ${ad.design.picture}`, photo ? `Photo: ${photo.prompt}` : null, html]
    .filter(Boolean).join("\n\n");
  return { imageResult: { ok: true, url, width, height }, instruction, overflow, html, log: renderLog({ photo, photoMs, firstWriteMs, redrawsFor, overflow, totalMs: Date.now() - startedAt }) };
}

const asDrawn = (ad) => ({ image_prompt: ad.design.image_prompt, on_image: ad.hook || null });

/** A picture build through v3's drawAd: drawn, looked at, fixed once. Same shape as a layout's return. */
async function drawPictureBuild({ ad, brand, logoUrl, productUrls, screenUrl, research, ctx, aspectRatio, meter, budgetMs }) {
  const refs = [
    ...productUrls.map((url) => ({ url, what: "the product" })),
    ...(screenUrl ? [{ url: screenUrl, what: "a screen the owner gave, to show exactly as it is" }] : []),
    ...(logoUrl ? [{ url: logoUrl, what: `the ${brand?.name || "brand"} logo` }] : []),
  ];
  try {
    const out = await drawAd({ ad: asDrawn(ad), research: research || { sections: {} }, refs, ctx, aspectRatio, meter, budgetMs });
    const instruction = `[creative v3 · picture · ${ad.design.format}] ${ad.design.image_prompt}`;
    return { imageResult: { ok: true, url: out.url, width: out.width, height: out.height }, instruction, overflow: out.still || [], log: { total_s: Object.values(out.seconds).reduce((a, b) => a + b, 0), picture: out.seconds, fixed_for: out.fix || null, kept: out.kept, shipped_with: out.still?.length ? out.still : null } };
  } catch (err) {
    return { imageResult: { ok: false, error: err?.message || "The picture didn't render." }, instruction: ad.design.image_prompt, overflow: [] };
  }
}

/**
 * What the drawing spent its time on, saved on the ad's chat entry (render_log) so a slow ad can be
 * read back (owner ask 2026-10-10: production gave no reason for a photo redone and two redraws).
 * Seconds, and each retry with what it was for. Pure.
 */
export function renderLog({ photo = null, photoMs = 0, firstWriteMs = 0, redrawsFor = [], overflow = [], totalMs = 0 }) {
  const s = (ms) => Math.round(ms / 100) / 10;
  return {
    total_s: s(totalMs),
    photo_s: photo ? s(photoMs) : null,
    first_layout_s: s(firstWriteMs),
    redraws: redrawsFor,
    shipped_with: overflow.length ? overflow : null,
  };
}
