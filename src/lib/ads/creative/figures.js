/**
 * The one place that knows what a FIGURE looks like in ad copy.
 *
 * A figure is a money amount, a percentage, or a multiple — the three shapes a
 * fabricated claim actually takes. Anything that names a number a customer would
 * hold us to goes through here, so a guard that checks "is this number backed by
 * something the advertiser said" only ever has one definition to check against.
 *
 * ⚠️ THIS REGEX HAS ALREADY SHIPPED WITH A HOLE ONCE, and that is why it lives in
 * its own file rather than beside its first caller. Live 2026-08-18 a carousel
 * card rendered "ROAS 4.2×" — U+00D7, the multiplication sign, which is what a
 * model writing about a multiple reaches for and what typography wants. The arm
 * that matched multiples only knew the ASCII letter x, so the whole
 * detect-retry-strip chain looked straight past a fabricated performance figure
 * on the one ad whose entire pitch was "we refund you if it doesn't work". A
 * guard that covers one spelling of its target covers nothing.
 *
 * The second caller (copy variants) arrived 2026-08-19. Two copies of a regex
 * that has already needed one fix is one copy that silently keeps the bug, so
 * the fix now lands in a single place for everyone.
 *
 * Both the sign and an uppercase X count, and a space may sit before either
 * ("3.4 ×"). Written so a bare grid spec stays invisible: "a 3x4 grid" has a word
 * character after the x, so it is not a multiple and is left alone.
 *
 * Pure, dependency-free.
 */

export const FIGURE_RE =
  /\$\s?\d[\d,]*(?:\.\d+)?\s?[kKmM]?\b|\b\d[\d,]*(?:\.\d+)?\s?%|\b\d[\d,]*(?:\.\d+)?\s?(?:[xX]\b|×)/g;

/**
 * Every figure across the given texts, as a set of comparable keys.
 *
 * Keys are folded so the ways of writing ONE number collapse together: "4.2x",
 * "4.2 ×" and "4.2X" all become "4.2x". Without that fold the notation alone
 * would read as a different, unsupported number, and a fact that genuinely
 * vouches for the claim would fail to.
 *
 * @param {...(string|null|undefined)} texts
 * @returns {string[]}
 */
export function figuresIn(...texts) {
  const found = new Set();
  for (const t of texts) {
    for (const m of String(t || "").matchAll(FIGURE_RE)) {
      found.add(m[0].replace(/\s+/g, "").replace(/[X×]$/, "x").trim());
    }
  }
  return [...found];
}
