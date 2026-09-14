/**
 * The one place that knows what a FIGURE looks like in ad copy.
 *
 * A figure is a money amount, a percentage, or a multiple — the three shapes a
 * fabricated claim actually takes. Anything that names a number a customer would
 * hold us to goes through here, so a guard that checks "is this number backed by
 * something the advertiser said" only ever has one definition to check against.
 * Lives in its own file, not beside its first caller, so a fix reaches every
 * caller (copy variants included) instead of drifting between copies.
 *
 * ⚠️ Multiples must match both the × sign (U+00D7, what a model writing "4.2×"
 * reaches for) and an ASCII x, with an optional space before either ("3.4 ×").
 * Written so a bare grid spec stays invisible: "a 3x4 grid" has a word character
 * after the x, so it is not a multiple and is left alone.
 *
 * ⚠️ Currency must match both symbol-first ("€49") and symbol-last ("49 €", the
 * European convention), or a price written the second way reads as an
 * unsupported figure and gets stripped back out of the ad.
 *
 * Pure, dependency-free.
 */

/**
 * Currency symbols Blot can emit. Not every symbol in Unicode — the ones the
 * region picker's countries actually use, plus the majors. Deliberately NO bare
 * letters: an "R" for the Brazilian real would make "R49" a money figure, and
 * "R$49" already matches on its "$" anyway.
 */
const CURRENCY_SYMBOLS = "$€£¥₹₽₺";

const AMOUNT = String.raw`\d[\d,]*(?:\.\d+)?\s?[kKmM]?`;

export const FIGURE_RE = new RegExp(
  // Symbol first: "$59", "€49.50"
  String.raw`[${CURRENCY_SYMBOLS}]\s?${AMOUNT}\b`
  // Symbol last: "49 €", "1.200,50 €" — the European convention
  + String.raw`|\b${AMOUNT}\s?[${CURRENCY_SYMBOLS}]`
  // Percentages and multiples, unchanged
  + String.raw`|\b\d[\d,]*(?:\.\d+)?\s?%`
  + String.raw`|\b\d[\d,]*(?:\.\d+)?\s?(?:[xX]\b|×)`,
  "g",
);

/**
 * Every figure across the given texts, as a set of comparable keys.
 *
 * Keys are folded so the ways of writing ONE number collapse together: "4.2x",
 * "4.2 ×" and "4.2X" all become "4.2x". Without that fold the notation alone
 * would read as a different, unsupported number, and a fact that genuinely
 * vouches for the claim would fail to.
 *
 * ⚠️ Currency position folds too. A brief written as "€49" and an ad rendering
 * it as "49 €" are the same price; both canonicalize to the symbol-first form,
 * or the guard reads one of them as an unsupported figure and strips it.
 *
 * @param {...(string|null|undefined)} texts
 * @returns {string[]}
 */
export function figuresIn(...texts) {
  const found = new Set();
  for (const t of texts) {
    for (const m of String(t || "").matchAll(FIGURE_RE)) {
      const key = m[0].replace(/\s+/g, "").replace(/[X×]$/, "x").trim();
      found.add(key.replace(new RegExp(`^(.+?)([${CURRENCY_SYMBOLS}])$`), "$2$1"));
    }
  }
  return [...found];
}
