/**
 * Seasonal CPA multipliers — Q4/Q1 only, cross-industry.
 * 1.0 = baseline. >1.0 = Meta charges more. <1.0 = Meta charges less.
 * Array index: 0=Jan, 1=Feb, ..., 11=Dec
 *
 * BASE is cross-industry (platform-wide CPM pattern, not per-vertical).
 * Per-industry monthly data exists for ~7 verticals from SuperAds but is
 * single-source, single-year — not reliable enough to override the base.
 * OVERRIDES are added only where multiple sources confirm a different pattern.
 *
 * Mar-Sep are 1.0 (no reliable monthly signal — data is inconsistent
 * across years). Once a campaign runs, past campaign data replaces these estimates.
 *
 * Sources verified against live pages (Apr 2026):
 * - Gupta Media 2024: full-year monthly CPM, billions of impressions
 * - SuperAds 2025: Apr-Jan monthly CPM by vertical ($3B ad spend)
 * - RightSideUp/Varos: Q4-Q5 transition data (6k+ advertisers)
 * - Birch: 3-year (2021-2023) seasonal pattern analysis
 *
 * REVIEW CADENCE: Quarterly. Next review: 2026-07-06.
 */

// Cross-industry base: all 21 industries use this unless overridden below.
//                    Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec
const BASE =        [0.77, 0.83, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.05, 1.20, 1.15];
const BASE_REASONS = { peak: "holiday season ad competition", dip: "post-holiday ad spending reset" };

// Industry overrides — only where we have per-vertical monthly data from SuperAds 2025.
const OVERRIDES = {
  "Retail & E-commerce": {
    //                Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec
    m:              [0.77, 0.83, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.10, 1.35, 1.30],
    peak: "Black Friday and holiday shopping", dip: "post-holiday ad spending reset",
  },
  "Nonprofit": {
    m:              [0.77, 0.83, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.05, 1.25, 1.35],
    peak: "year-end giving and Giving Tuesday", dip: "post-holiday donor fatigue",
  },
};

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

/** Returns seasonal CPA multiplier. 1.0 = baseline. Clamped 0.5-2.0. */
export function getSeasonalMultiplier(industryLabel, date = new Date()) {
  const entry = OVERRIDES[industryLabel];
  const mult = entry ? entry.m[date.getMonth()] : BASE[date.getMonth()];
  return Math.max(0.5, Math.min(2.0, mult));
}

/** Returns human-readable seasonal context, or null if within normal range (0.90-1.05). */
export function getSeasonalContext(industryLabel, date = new Date()) {
  const entry = OVERRIDES[industryLabel];
  const mult = entry ? entry.m[date.getMonth()] : BASE[date.getMonth()];
  if (mult <= 1.05 && mult >= 0.90) return null;
  const pct = Math.round(Math.abs(mult - 1.0) * 100);
  const dir = mult > 1.0 ? "higher" : "lower";
  const reason = mult > 1.0 ? (entry?.peak || BASE_REASONS.peak) : (entry?.dip || BASE_REASONS.dip);
  return `Ad costs are typically ${pct}% ${dir} in ${MONTHS[date.getMonth()]} due to ${reason}`;
}
