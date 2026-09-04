/**
 * Money formatting — the one helper for every currency Blot displays.
 *
 * Blot handles three separate money domains and they must not be collapsed:
 *   - AD MONEY    (Meta spend, budgets, CPA, CPM) → the ad account's currency
 *   - STORE MONEY (product price, AOV, revenue)   → the Shopify/store currency
 *   - BLOT BILLING (credits, plans, Stripe)       → always USD, never formatted here
 *
 * ⚠️ USD OUTPUT MUST STAY BYTE-IDENTICAL to the hand-rolled template literals this
 * replaces, because the sweep lands incrementally and a half-converted screen must
 * not show two spellings of the same number. That is what `precision` is for: the
 * three modes below are the three patterns that already existed in the codebase.
 *
 * Always formats in the `en-US` locale with the given currency ("€59.00", never
 * "59,00 €"). Deliberate: server-built prompt strings and client-rendered tables
 * would otherwise disagree, and the UI is English, so grouping should match the
 * rest of it. The currency decides the SYMBOL, the locale decides the SHAPE.
 */

/**
 * Currencies with no minor unit. Meta returns amounts in the currency's minor
 * unit, so for these an integer is already whole yen/won — dividing by 100 would
 * under-report spend by 100x. Not hypothetical: Meta bills JPY and KRW accounts.
 */
const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/** Minor units per major unit: 100 for dollars/euros, 1 for yen. */
export function minorUnitDivisor(currency) {
  return ZERO_DECIMAL.has(String(currency || "").toUpperCase()) ? 1 : 100;
}

/**
 * Format a minor-unit integer as money.
 *
 * @param {number|null|undefined} minor - Amount in the currency's minor unit (cents).
 * @param {string} [currency="USD"] - ISO 4217 code.
 * @param {object} [opts]
 * @param {"auto"|"exact"|"whole"} [opts.precision="auto"] -
 *   "exact" → always 2dp ($59.00) · "whole" → 0dp ($59) ·
 *   "auto"  → drop a trailing .00 ($59, but $59.50)
 * @returns {string}
 */
export function formatMoney(minor, currency = "USD", { precision = "auto" } = {}) {
  const code = String(currency || "USD").toUpperCase();
  const divisor = minorUnitDivisor(code);
  const n = Number(minor);
  const major = Number.isFinite(n) ? n / divisor : 0;

  // A zero-decimal currency has no fractional part to show or hide, so "exact"
  // and "auto" both collapse to whole units.
  const digits =
    divisor === 1 || precision === "whole" ? 0
      : precision === "exact" ? 2
        : Number.isInteger(major) ? 0 : 2;

  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(major);
  } catch {
    // An unknown or malformed code must never take a page down. Fall back to the
    // code as a prefix ("XYZ 59.00") rather than guessing a symbol.
    return `${code} ${major.toFixed(digits)}`;
  }
}

/**
 * The bare symbol for a currency ("$", "€", "£"), for the few places that need a
 * glyph rather than a formatted amount (axis prefixes, input adornments).
 * Falls back to the ISO code, which is always safe to show.
 */
export function moneySymbol(currency = "USD") {
  const code = String(currency || "USD").toUpperCase();
  try {
    const parts = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value || code;
  } catch {
    return code;
  }
}
