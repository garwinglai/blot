/**
 * marginTierBracket — bucket gross-margin percent into HIGH | MID | LOW.
 *
 * Master §7 thresholds: HIGH ≥50%, MID 25-50%, LOW <25%.
 *
 * Used as a dimension on platform_benchmarks (write-side in
 * aggregate-benchmarks/route.js, read-side in resolveBenchmarks.js).
 *
 * Pure function. Returns null for missing or invalid input so callers can
 * default to "all" / no-filter at their lookup site.
 */

// Source: master §7 platform_benchmarks margin_tier dim | confidence: HIGH
const HIGH_FLOOR_PCT = 50;
const MID_FLOOR_PCT = 25;

/**
 * @param {number|null|undefined} marginPercent - Gross margin percentage (0-100)
 * @returns {"HIGH"|"MID"|"LOW"|null}
 */
export function marginTierBracket(marginPercent) {
  if (marginPercent == null) return null;
  if (typeof marginPercent !== "number" || !Number.isFinite(marginPercent)) return null;
  if (marginPercent < 0) return null;
  if (marginPercent >= HIGH_FLOOR_PCT) return "HIGH";
  if (marginPercent >= MID_FLOOR_PCT) return "MID";
  return "LOW";
}
