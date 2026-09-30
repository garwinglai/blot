/**
 * Blot lays out a v2 ad as one HTML page, so code sets every letter.
 *
 * The brief is the experiment's (2026-09-29) with the three things its renders got wrong
 * said as what to do instead: the logo file already carries the name, interface text has
 * to read on a phone, and the ad carries only the words it was given.
 */
import { generateTextWithFallback } from "@/lib/ai/core/router";

const pick = (text) => {
  const m = String(text || "").match(/```html\s*([\s\S]*?)```/);
  return (m ? m[1] : String(text || "")).trim();
};

export function adHtmlBrief({ ad, brand, width, height, hasLogo, hasPhoto, hasProduct = false, overflow = [] }) {
  return [
    `Build this Meta feed ad as one self-contained HTML file, exactly ${width}x${height} px (body margin 0, overflow hidden).`,
    `Brand: ${brand.name}. Colors: ${brand.colors || "choose a palette that fits the brand"}.`,
    `Kind of picture: ${ad.design.format}.`,
    `What the image shows: ${ad.design.picture}`,
    ad.hook ? `Words on the image, exactly and only these: "${ad.hook}"` : "No words on the image beyond what lives inside a depicted screen or conversation.",
    hasPhoto ? "The photograph is at PHOTO_URL. Make it the main visual (object-fit: cover) and set the words over or beside it in real type, readable on a phone." : null,
    !hasPhoto && hasProduct ? "The product's own photo is at PRODUCT_URL. Wherever the ad shows the product, use that image (object-fit: contain), never a drawing of it." : null,
    !hasPhoto && !hasProduct ? "There is no product photo, so show the product through its own screen, its words or type, never an image of it." : null,
    hasLogo
      ? "The logo is at LOGO_URL and already contains the brand's name, so place it small on its own, without the name set again beside it."
      : `There is no logo file. Set "${brand.name}" small in type as the sign-off.`,
    "Make it look like a senior designer built it in Figma: one focal point, large confident type, and the whole frame composed, with the focal element filling it rather than floating in empty space.",
    "Every word and the logo sit on a ground with strong contrast.",
    "Anything inside a depicted screen, chat or table uses real words and is at least 22px, so it reads on a phone; show fewer rows rather than smaller ones.",
    "Size a depicted screen or card to what it holds, so it carries no empty space of its own.",
    "The ad carries only the words above, the logo, and what lives inside a depicted screen: no extra labels, eyebrows, taglines or buttons of its own.",
    overflow.length ? `The last version broke: ${overflow.map((t) => `"${t}"`).join(", ")} ran outside its box, off the canvas, or failed to load. Make every line fit inside the frame and use only the images named here.` : null,
    "Google Fonts via <link> are fine. The only images are the ones named above (PHOTO_URL, PRODUCT_URL, LOGO_URL); anything else is drawn in HTML and CSS. Output only the HTML in one ```html block.",
  ].filter(Boolean).join("\n");
}

/** @returns {Promise<string>} the HTML, with PHOTO_URL / LOGO_URL placeholders still in it */
export async function writeAdHtml(args) {
  const result = await generateTextWithFallback("analysis", {
    prompt: adHtmlBrief(args),
    maxOutputTokens: 12000,
    meter: args.meter,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
  }, "claude-opus");
  return pick(result.text);
}
