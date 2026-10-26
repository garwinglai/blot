/**
 * A customer's words, as an ad may set them: the quote only, with no name after it.
 *
 * ⚠️ A NAME IN AN AD NEEDS THAT PERSON'S PERMISSION (owner call 2026-10-26). A review on the site is
 * not consent to be named in a paid ad (right of publicity), and the words alone are still a real
 * customer's. The site read stores the credit with the quote ("… fantastic!" – Marcilea), which the
 * owner still sees on their facts; what reaches an ad is the words. Pure.
 */
// The quote's end (a closing mark or a sentence end), then a spaced dash and a short name.
const CREDITED = /^(.*?[”"!?.])\s+[–—-]\s+[^"“”]{1,60}$/s;

export function quoteWords(text) {
  const t = String(text || "").trim();
  const words = (t.match(CREDITED)?.[1] || t).trim();
  return words.replace(/^["“](.*)["”]$/s, "$1").trim();
}
