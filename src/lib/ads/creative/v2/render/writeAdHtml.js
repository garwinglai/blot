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

const TONE = {
  light: "The logo is light-colored, so it needs a dark area behind it.",
  dark: "The logo is dark, so it needs a light area behind it.",
  mid: "The logo is mid-toned, so it needs a clearly lighter or darker area behind it.",
};

export function adHtmlBrief({ ad, brand, width, height, hasLogo, logoTone = null, hasPhoto, hasProduct = false, overflow = [] }) {
  return [
    `Build this Meta feed ad as one self-contained HTML file, exactly ${width}x${height} px (body margin 0, overflow hidden).`,
    brand.colors
      ? `Brand: ${brand.name}. Its colors are ${brand.colors}: use them as accents (pills, highlighted words, buttons inside a depicted screen, the logo). Choose the rest of the palette yourself so the ad looks designed and sits well with them.`
      : `Brand: ${brand.name}. It has no colors on file, so choose a palette that fits it.`,
    ad.design.ground ? `The ad's ground is ${ad.design.ground}.` : null,
    ad.label ? `The ad argues: ${ad.label}.${ad.buyer_reason ? ` Why this buyer acts on it: ${ad.buyer_reason}` : ""}` : null,
    `Kind of picture: ${ad.design.format}.`,
    `What the image shows: ${ad.design.picture}`,
    ad.hook ? `Words on the image, exactly and only these: "${ad.hook}"` : "No words on the image beyond what lives inside a depicted screen or conversation.",
    hasPhoto && ad.design.render === "photo" ? "The photograph is at PHOTO_URL. Make it the main visual (object-fit: cover) and set the words over or beside it in real type, readable on a phone." : null,
    hasPhoto && ad.design.render !== "photo" ? "The photograph is at PHOTO_URL. Use it wherever the layout shows something real, large, never as a thumbnail." : null,
    !hasPhoto && hasProduct ? "The product's own photo is at PRODUCT_URL. Wherever the ad shows the product, use that image (object-fit: contain), never a drawing of it." : null,
    !hasPhoto && !hasProduct ? "There is no product photo, so show the product through its own screen, its words or type, never an image of it." : null,
    hasLogo
      ? "The logo is at LOGO_URL and already contains the brand's name, so place it small on its own, without the name set again beside it. Give it a height and let its width follow (object-fit: contain), so it is never cropped."
      : `There is no logo file. Set "${brand.name}" small in type as the sign-off.`,
    hasLogo && TONE[logoTone] ? TONE[logoTone] : null,
    "Make it look like a senior designer built it in Figma: one focal point, large confident type, and the whole frame composed, with the focal element filling it rather than floating in empty space.",
    "Every word and the logo sit on a ground with strong contrast.",
    "A depicted screen, chat or table is cropped close to the moment that matters and scaled up to fill most of the frame. Its words are real and at least 22px, so it reads on a phone; show fewer rows rather than smaller ones.",
    "Size a depicted screen or card to what it holds, so it carries no empty space of its own.",
    "The ad carries only the words above, the logo, and what lives inside a depicted screen: no extra labels, eyebrows, taglines or buttons of its own.",
    overflow.length ? `The last version had these problems: ${overflow.join("; ")}. Fix every one, keeping every line inside the frame, using only the images named here, and drawing no button outside a depicted screen.` : null,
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
