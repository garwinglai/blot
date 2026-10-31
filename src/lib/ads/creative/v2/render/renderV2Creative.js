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
 * misspelled, and the owner's approved words are the ones that run. A layout is rewritten only for
 * its measured faults (htmlToPng).
 *
 * ⚠️ NO MODEL LOOKS AT THE FINISHED AD (owner call 2026-10-31, step 6 of the one-agent
 * simplification). An Opus review of the layout, a defect check on its photograph and a look at
 * every picture build each redrew once; all three are gone, to see the raw quality first.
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
import { uploadToFal } from "@/services/fal/upload";
import { writeAdHtml } from "./writeAdHtml";
import { htmlToPng } from "./htmlToPng";
import { warmBrowser } from "./browser";
import { logoTone } from "./inspectRender";
import { onceMoreOnReset } from "./onceMoreOnReset";
import { DEVICE } from "../reference/referenceBrief";
import { drawAd } from "@/lib/ads/creative/v3/drawAd";

const SIZES = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920] };
const PHOTO_TIMEOUT_MS = 120000;
// Under the build's 4-minute lease and Vercel's 300s, with room for the upload and the save.
const RENDER_BUDGET_MS = 190000;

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
  // The look comes from the idea's own photo line; this asks only that it reads as a real photograph.
  // Positive and short: a named failure in an image prompt summons it (feedback 2026-09).
  const screens = DEVICE.test(photo) ? " Every screen in it is switched off and dark." : "";
  return `${lead}${photo} A real photograph, with real textures, real light and the small imperfections of the moment.${screens} No text, words or logos anywhere.`;
}

export async function photoFor({ ad, brand, productUrls, ctx, aspectRatio, meter, person = false }) {
  const prompt = photoPrompt(ad, productUrls.length > 0, person);
  // The words and the mark are set over this photograph afterwards, in code.
  const result = await renderCreative({ intent: "scene", approvedPrompt: prompt, imageUrls: productUrls, ctx, model: ctx?.imageModel, aspectRatio, needsText: false, timeoutMs: PHOTO_TIMEOUT_MS, maxRetries: 1 });
  return { result, prompt };
}

/** @returns {Promise<{ imageResult, instruction, overflow: string[] }>} same shape generateOneCreative returns */
// budgetMs: the wall clock this ad gets. A chat turn has less than a build, since the writer and
// the reply share its 300s.
// reference: an ad the owner gave to build from ({ url, mode: "exact" | "like" }); screenUrl: their
// screenshot, placed inside a drawn phone or screen as the real image (migration item 4).
// photoIn: a photograph already made for this ad (a carousel makes every card's at once); card and
// setLook: which card of a carousel this is, and card 1's drawing for the cards after it.
export async function renderV2Creative({ ad, brand, logoUrl = null, productUrls = [], facts = [], quotes = null, ctx = null, aspectRatio = "4:5", meter = null, budgetMs = RENDER_BUDGET_MS, reference = null, screenUrl = null, person = false, photoIn = null, card = null, setLook = null }) {
  const { width, height } = sizeFor(aspectRatio);
  // ⚠️ A PICTURE BUILD IS DRAWN WHOLE BY THE IMAGE MODEL, THE SAME WAY IN EVERY PATH (owner call
  // 2026-10-11). An ad the owner gave to copy, or a carousel card, is still laid out here.
  if (ad.design.build === "picture" && ad.design.image_prompt && !reference && !card) {
    return drawPictureBuild({ ad, brand, logoUrl, productUrls, screenUrl, ctx, aspectRatio, budgetMs });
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
   * Draw, measure, redraw. A measured fault (text off the frame, a broken image, an invented number)
   * is a defect rather than a matter of taste, so it earns a redraw, carrying every fault seen so far
   * so the writer does not trade one break for another (smoke render 2026-09-30: "One shoe." off the
   * bottom, then "Weekend" off the right). At most four layouts; the draw with the fewest measured
   * faults ships. Four, not three: test set round 7 (2026-10-01) shipped 3 of 24 ads with a measured
   * break still on them (a price off the frame, a drawn button) after two.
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
  // Why each redraw happened, for the render log: every measured fault so far.
  const redrawsFor = [];
  for (let redraws = 0; best.overflow.length && redraws < 3; redraws += 1) {
    // Another layout has to fit in what is left, or the best one so far ships.
    if (left() < lastDrawMs) break;
    const t = Date.now();
    redrawsFor.push({ by: "measured", faults: [...new Set(seen)] });
    drawn = await draw([...new Set(seen)]);
    lastDrawMs = Date.now() - t;
    seen.push(...drawn.overflow);
    if (drawn.overflow.length <= best.overflow.length) best = drawn;
  }
  const { html, png } = best;
  const overflow = best.overflow;

  const url = await onceMoreOnReset(() => uploadToFal(new Blob([png], { type: "image/png" })));
  // What made this picture, so the owner can read why it looks the way it does.
  const instruction = [`[creative v2 · ${ad.design.render} · ${ad.design.format}] ${ad.design.picture}`, photo ? `Photo: ${photo.prompt}` : null, html]
    .filter(Boolean).join("\n\n");
  return { imageResult: { ok: true, url, width, height }, instruction, overflow, html, log: renderLog({ photo, photoMs, firstWriteMs, redrawsFor, overflow, totalMs: Date.now() - startedAt }) };
}

const asDrawn = (ad) => ({ image_prompt: ad.design.image_prompt, on_image: ad.hook || null });

/** A picture build through v3's drawAd: drawn once. Same shape as a layout's return. */
async function drawPictureBuild({ ad, brand, logoUrl, productUrls, screenUrl, ctx, aspectRatio, budgetMs }) {
  const refs = [
    ...productUrls.map((url) => ({ url, what: "the product" })),
    ...(screenUrl ? [{ url: screenUrl, what: "a screen the owner gave, to show exactly as it is" }] : []),
    ...(logoUrl ? [{ url: logoUrl, what: `the ${brand?.name || "brand"} logo` }] : []),
  ];
  try {
    const out = await drawAd({ ad: asDrawn(ad), refs, ctx, aspectRatio, budgetMs });
    const instruction = `[creative v3 · picture · ${ad.design.format}] ${ad.design.image_prompt}`;
    return { imageResult: { ok: true, url: out.url, width: out.width, height: out.height }, instruction, overflow: [], log: { total_s: out.seconds.draw, picture: out.seconds } };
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
