/**
 * Draws a creative v2 ad by the route its concept chose.
 *
 *   photo    → the image model makes the photograph with no words in it (checked and
 *              rerolled like every campaign image), then code sets the words over it.
 *   designed → Blot lays the whole ad out as HTML and code renders it: chats, screens,
 *              comparisons, charts and numbers, where every letter must be real type. A
 *              layout that shows something real gets its photograph made first.
 *
 * ⚠️ THE IMAGE MODEL NEVER DRAWS LETTERS ON THIS ROAD. Words set in HTML cannot come back
 * misspelled, and the owner's approved words are the ones that run. A layout whose text
 * escapes its box is rewritten once with the measured fault (htmlToPng).
 */
import { renderCreativeChecked } from "@/lib/ai/agents/blot/creativePhase/generation/renderCreativeChecked";
import { uploadToFal } from "@/services/fal/upload";
import { writeAdHtml } from "./writeAdHtml";
import { htmlToPng } from "./htmlToPng";
import { logoTone } from "./inspectRender";

const SIZES = { "1:1": [1080, 1080], "4:5": [1080, 1350], "9:16": [1080, 1920] };
const PHOTO_TIMEOUT_MS = 120000;

export const sizeFor = (aspectRatio) => {
  const [width, height] = SIZES[aspectRatio] || SIZES["4:5"];
  return { width, height };
};

export function photoPrompt(ad, withProduct) {
  const lead = withProduct ? "Use the product from the reference image exactly as it looks. " : "";
  return `${lead}${ad.design.photo || ad.design.picture} Real photograph, natural light. No text, words or logos anywhere.`;
}

async function photoFor({ ad, brand, productUrls, ctx, aspectRatio, meter }) {
  const prompt = photoPrompt(ad, productUrls.length > 0);
  const result = await renderCreativeChecked({
    // The words and the mark are set over this photograph afterwards, in code.
    advertiser: brand.name, textless: true, expectsBrand: false, meter,
    renderArgs: { intent: "scene", approvedPrompt: prompt, imageUrls: productUrls, ctx, model: ctx?.imageModel, aspectRatio, needsText: false, timeoutMs: PHOTO_TIMEOUT_MS, maxRetries: 1 },
  });
  return { result, prompt };
}

/** @returns {Promise<{ imageResult, instruction, overflow: string[] }>} same shape generateOneCreative returns */
export async function renderV2Creative({ ad, brand, logoUrl = null, productUrls = [], ctx = null, aspectRatio = "4:5", meter = null }) {
  const { width, height } = sizeFor(aspectRatio);
  let photo = null;
  // Any ad that shows something real gets a photograph, whether it fills the frame or sits in a
  // layout (a comparison, a before and after). Drawing real things in HTML shipped blank boxes.
  if (ad.design.render === "photo" || ad.design.photo) {
    photo = await photoFor({ ad, brand, productUrls, ctx, aspectRatio, meter });
    if (!photo.result?.ok || !photo.result.url) return { imageResult: photo.result, instruction: photo.prompt, overflow: [] };
  }

  const tone = logoUrl ? await logoTone(logoUrl) : null;
  let html = "";
  let overflow = [];
  let png = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    html = await writeAdHtml({ ad, brand, width, height, hasLogo: Boolean(logoUrl), logoTone: tone, hasPhoto: Boolean(photo), hasProduct: productUrls.length > 0, overflow });
    const filled = html.replaceAll("PHOTO_URL", photo?.result.url || "").replaceAll("PRODUCT_URL", productUrls[0] || "").replaceAll("LOGO_URL", logoUrl || "");
    ({ png, overflow } = await htmlToPng(filled, { width, height, logoUrl }));
    if (!overflow.length) break;
  }

  const url = await uploadToFal(new Blob([png], { type: "image/png" }));
  // What made this picture, so the owner can read why it looks the way it does.
  const instruction = [`[creative v2 · ${ad.design.render} · ${ad.design.format}] ${ad.design.picture}`, photo ? `Photo: ${photo.prompt}` : null, html]
    .filter(Boolean).join("\n\n");
  return { imageResult: { ok: true, url, width, height }, instruction, overflow };
}
