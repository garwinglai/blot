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

/**
 * What a figure MEANS, independent of how it was written.
 *
 * ⚠️ TWO SPELLINGS OF ONE NUMBER MUST COMPARE EQUAL OR A REAL PRICE READS AS INVENTED.
 * `figuresIn` folds notation (4.2× / 4.2X → "4.2x") and currency position (49 € → "€49"),
 * which is all its own callers needed. It does not fold VALUE: a product row stores
 * `price_display: "$59.00"` and an ad writes "$59/mo", so a guard comparing the two raw
 * keys would flag this advertiser's own price as a number they do not have.
 *
 * Folds the three ways one amount gets written: trailing zeros ("$59.00" → "$59"),
 * thousands separators ("$3,000" → "$3000") and short scale ("$3k" → "$3000"). That last
 * one is deliberate — "$3k" and "$3,000" are the same claim and a reader holds us to
 * either.
 *
 * Additive on purpose: `figuresIn` still returns exactly what it always did, because the
 * art director's stripper prints its keys back into a correction and needs the spelling
 * the frame actually used.
 *
 * @param {string} figure One key from `figuresIn`.
 * @returns {string} A comparison key. Kind-prefixed, so 50% and $50 never collide.
 */
export function figureValue(figure) {
  const raw = String(figure || "").trim();
  if (!raw) return "";
  const symbol = [...CURRENCY_SYMBOLS].find((c) => raw.includes(c));
  const kind = symbol || (raw.includes("%") ? "%" : "x");
  const digits = raw.replace(/[^\d.,kKmM]/g, "");
  const scale = /[kK]$/.test(digits) ? 1e3 : /[mM]$/.test(digits) ? 1e6 : 1;
  const num = Number.parseFloat(digits.replace(/,/g, "").replace(/[kKmM]$/, ""));
  return Number.isFinite(num) ? `${kind}${num * scale}` : `${kind}${raw.toLowerCase()}`;
}

/**
 * The figures in these texts, folded to values — the set a guard checks a claim against.
 */
export function figureValuesIn(...texts) {
  return new Set(figuresIn(...texts).map(figureValue));
}

/**
 * A count of things: a number before a plural noun ("3 live campaigns", "20 ads"). A clock time, a
 * date ("7 May") and a label ("ad set 2") are not counts. One thing is never a claim. Pure.
 */
export const COUNT = /\b\d+\s+(?:[a-z]+\s+){0,2}[a-z]{2,}s\b/g;
export const countsIn = (...texts) => texts.flatMap((t) => String(t || "").match(COUNT) || []).filter((c) => parseInt(c, 10) > 1);

/**
 * A measurement: a number with a unit of weight, volume, distance or energy ("4 oz", "0.0 kg").
 * Not money, a share or a multiple, so FIGURE_RE never saw it, and an idea offered "0.0 kg CO₂e"
 * and "4 oz. per shoe" on its image with nothing about the business saying either (live test
 * 2026-10-02). Units lowercase on purpose: "5G" is a network, not five grams. Keys pair the value
 * with the unit, so a true "4 oz" is never vouched for by an unrelated "4". Pure.
 */
export const MEASURE = /\b(\d+(?:[.,]\d+)?)\s?(kg|g|mg|lbs?|oz|ml|l|km|mi|miles?|cm|mm|ft|kWh)\b/g;
const UNIT = { lbs: "lb", miles: "mi", mile: "mi" };
export const measuresIn = (...texts) => texts.flatMap((t) => [...String(t || "").matchAll(MEASURE)]
  .map((m) => `${parseFloat(m[1].replace(",", "."))} ${UNIT[m[2]] || m[2]}`));
