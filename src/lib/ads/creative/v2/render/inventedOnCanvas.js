/**
 * A number on the finished ad that its own words never had. Pure.
 *
 * ⚠️ THE LAYOUT WRITER CAN ADD WHAT THE CONCEPT NEVER SAID. The concept's words (image line,
 * picture, copy) are held to the business's facts before the owner sees them (checkV2Concepts),
 * so they are the whole list of figures this ad may show. Smoke render 2026-09-30: an Allbirds
 * layout printed "$110" under a shoe that costs $98, a price nothing in the concept named.
 */
import { figuresIn, figureValue } from "@/lib/ads/creative/figures";

/** The punctuation that reads as machine-written (checkAdCopy AI_PUNCTUATION). */
const MACHINE_PUNCTUATION = /[—;]/;

/** @returns {string[]} faults worded for the layout writer */
export function inventedOnCanvas(shownText, allowedTexts) {
  if (!Array.isArray(allowedTexts)) return [];
  const allowed = new Set(figuresIn(...allowedTexts).map(figureValue));
  const invented = [...new Set(figuresIn(shownText))].filter((f) => !allowed.has(figureValue(f)));
  return invented.length
    ? [`the ad shows ${invented.map((f) => `"${f}"`).join(", ")}, a number this ad was never given; take it out, since every figure it shows has to come from the words and picture above`]
    : [];
}

/**
 * An em dash or semicolon anywhere on the finished ad. Pure.
 *
 * ⚠️ THE COPY CHECK NEVER SEES WORDS THE LAYOUT WRITER ADDS. Harness build 2026-09-30: a chat
 * bubble the concept never wrote said "Sorry — your budget's too small", and nothing read it.
 * @returns {string[]} faults worded for the layout writer
 */
export function punctuationOnCanvas(shownText) {
  const lines = String(shownText || "").split(/\n+/).map((l) => l.trim()).filter((l) => MACHINE_PUNCTUATION.test(l));
  return lines.length
    ? [`"${lines[0].slice(0, 80)}" uses an em dash or a semicolon, which reads as machine-written; use a comma or a full stop instead`]
    : [];
}
