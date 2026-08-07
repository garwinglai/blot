/**
 * The instruction the canvas editor sends when someone asks AI to change an
 * image, with the brand attached ONLY when the brand is actually the subject.
 *
 * The canvas route used to send the raw prompt straight to Fal. That is right
 * for most of what people type there ("make brighter", "remove the vase") and
 * badly wrong for the rest: "add a headline that says 50% off" produced whatever
 * black sans-serif the model felt like, on an ad whose every other element came
 * out of the art director in the brand's rust and cream. Same image, two
 * different companies, depending on which panel you used.
 *
 * So this does not wrap everything. Wrapping a scene change in a palette
 * instruction fights the edit, which is why the route deliberately sent prompts
 * through untouched in the first place. It adds the brand when the ask is about
 * TEXT or about COLOUR, and returns the prompt verbatim otherwise.
 *
 * Pure — no IO, fully unit-testable.
 */

import { brandColors, brandFonts } from "@/lib/brand/brandStyle";

// Asks where the brand is the subject. Deliberately a keyword test rather than a
// model call: this is routing, it runs on every keystroke-driven edit, and a miss
// costs nothing (the prompt goes through exactly as it does today).
const TEXT_WORDS = /\b(text|headline|caption|title|copy|word|words|say|says|saying|write|label|banner|sticker|badge|type|font|typography|cta|button|subtitle|tagline)\b/i;
const COLOR_WORDS = /\b(colou?r|colou?rs|palette|recolou?r|tint|shade|brand|on-brand|branding)\b/i;

/** Typographic craft, the same floor the art director holds generated ads to. */
const TEXT_CRAFT =
  "Any text must be large enough to read as a small square in a phone feed, fully inside the "
  + "frame, correctly spelled, and set with enough contrast against what sits behind it. Render "
  + "every quoted string exactly as written.";

/**
 * @param {Object} args
 * @param {string} args.prompt — what the user typed
 * @param {Object|null} [args.brand] — the brand kit ({ colors, typography })
 * @returns {string}
 */
export function buildCanvasEditInstruction({ prompt, brand = null }) {
  const ask = (prompt || "").trim();
  if (!ask) return "";

  const wantsText = TEXT_WORDS.test(ask);
  const wantsColor = COLOR_WORDS.test(ask);
  if (!wantsText && !wantsColor) return ask;

  const colors = brandColors(brand?.colors);
  const fonts = brandFonts(brand?.typography);

  const parts = [ask];
  if (colors.length || fonts.length) {
    const bits = [];
    if (colors.length) bits.push(`its colours are ${colors.join(", ")}`);
    if (fonts.length) bits.push(`its type is ${fonts.join(", ")} or a close match`);
    parts.push(
      `Keep it on brand: ${bits.join(", and ")}. Use them for anything you add rather than `
      + "inventing a palette or a typeface. Everything already in the image that the change "
      + "does not touch stays exactly as it is.",
    );
  }
  if (wantsText) parts.push(TEXT_CRAFT);
  return parts.join(" ");
}
