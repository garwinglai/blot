/**
 * Industry-specific seasonal CPA multipliers.
 * 1.0 = baseline (September). >1.0 = higher CPA. <1.0 = lower CPA.
 * Array index: 0=Jan, 1=Feb, ..., 11=Dec
 *
 * Base pattern: Gupta Media 2024 cross-industry CPM, billions of impressions.
 * Industry adjustments: SuperAds 2025 vertical CPMs, Birch 3-year analysis,
 * RightSideUp/Varos Q4/Q5 transition data, Tinuiti BFCM 2024.
 *
 * REVIEW CADENCE: Quarterly
 */

const PLAYBOOK_META = {
  lastReviewed: "2026-04-05",
  nextReviewDue: "2026-07-05",
  sources: [
    { name: "Gupta Media CPM Tracker", url: "https://www.guptamedia.com/social-media-ads-cost", year: 2024 },
    { name: "SuperAds CPM by Vertical", url: "https://www.superads.ai/facebook-ads-costs/cpm-cost-per-mille", year: 2025 },
    { name: "RightSideUp/Varos Q4-Q5", url: "https://www.rightsideup.com/blog/q4-advertising-trends", year: 2024 },
    { name: "Birch 3-Year Meta Analysis", url: "https://bir.ch/blog/meta-ad-costs-analysis", year: 2023 },
    { name: "Tinuiti BFCM 2024", url: "https://tinuiti.com/blog/ecommerce/2024-cyber-five-ad-trends", year: 2024 },
  ],
};

//                                          Jan   Feb   Mar   Apr   May   Jun   Jul   Aug   Sep   Oct   Nov   Dec
const SEASONALITY = {
  "Automotive":                   { m: [0.73, 0.79, 0.88, 0.93, 1.00, 1.00, 0.85, 0.96, 1.00, 1.08, 1.13, 1.25], peak: "year-end sales events", dip: "post-holiday ad reset" },
  "Food & Beverage":              { m: [0.80, 0.84, 0.92, 0.92, 0.97, 0.98, 0.90, 0.97, 1.00, 1.05, 1.12, 1.22], peak: "holiday season demand", dip: "post-holiday spending pullback" },
  "Retail & E-commerce":          { m: [0.70, 0.78, 0.88, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.10, 1.35, 1.35], peak: "Black Friday and holiday shopping", dip: "post-holiday ad spending reset" },
  "Health & Wellness":            { m: [0.83, 0.82, 0.90, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.08, 1.16, 1.25], peak: "holiday and New Year resolution demand", dip: "post-resolution spending dip" },
  "Beauty & Personal Care":       { m: [0.73, 0.87, 0.88, 0.88, 1.02, 0.98, 0.85, 0.96, 1.00, 1.08, 1.20, 1.30], peak: "holiday gifting season", dip: "post-holiday spending reset" },
  "Technology & SaaS":            { m: [0.73, 0.79, 0.93, 0.88, 0.97, 0.92, 0.82, 0.92, 1.00, 1.13, 1.21, 1.30], peak: "enterprise year-end budget flush", dip: "summer IT budget planning lull" },
  "Professional Services":        { m: [0.73, 0.79, 0.88, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.08, 1.16, 1.30], peak: "year-end planning and Q1 prep", dip: "post-holiday spending pullback" },
  "Home & Living":                { m: [0.73, 0.79, 0.88, 0.93, 1.02, 1.03, 0.85, 0.96, 1.00, 1.08, 1.26, 1.30], peak: "Black Friday home deals and holiday decor", dip: "post-holiday spending reset" },
  "Home Services":                { m: [0.73, 0.79, 0.88, 0.98, 1.07, 1.08, 0.95, 0.96, 1.00, 1.05, 1.10, 1.18], peak: "spring and summer peak season", dip: "winter service slowdown" },
  "Kids & Baby":                  { m: [0.73, 0.79, 0.88, 0.88, 0.97, 0.98, 0.85, 1.06, 1.00, 1.08, 1.21, 1.35], peak: "holiday toy and gift season", dip: "post-holiday spending reset" },
  "Legal Services":               { m: [0.73, 0.79, 0.88, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.08, 1.16, 1.30], peak: "year-end legal planning", dip: "post-holiday spending pullback" },
  "Fashion & Apparel":            { m: [0.73, 0.79, 0.93, 0.88, 0.97, 0.98, 0.85, 1.01, 1.05, 1.08, 1.26, 1.30], peak: "Black Friday and holiday fashion", dip: "post-holiday markdowns" },
  "Travel & Hospitality":         { m: [0.73, 0.79, 0.88, 0.88, 1.07, 1.08, 1.05, 0.96, 0.95, 1.08, 1.16, 1.15], peak: "summer travel and holiday booking", dip: "post-holiday booking lull" },
  "Education":                    { m: [0.73, 0.79, 0.83, 0.83, 0.92, 0.95, 0.85, 1.01, 1.05, 1.08, 1.16, 1.25], peak: "fall enrollment season", dip: "spring academic lull" },
  "Entertainment & Media":        { m: [0.73, 0.79, 0.88, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.08, 1.16, 1.30], peak: "holiday entertainment spending", dip: "post-holiday engagement drop" },
  "Fitness & Sports":             { m: [0.81, 0.82, 0.90, 0.88, 0.92, 0.92, 0.82, 0.92, 1.00, 1.08, 1.16, 1.25], peak: "holiday gift and Q4 competition", dip: "summer outdoor alternatives" },
  "Finance & Insurance":          { m: [0.73, 0.79, 0.98, 0.98, 0.97, 0.92, 0.82, 0.92, 1.00, 1.13, 1.21, 1.30], peak: "open enrollment and year-end planning", dip: "summer financial planning lull" },
  "Real Estate":                  { m: [0.73, 0.79, 0.98, 0.98, 1.07, 0.98, 0.85, 0.96, 1.00, 1.08, 1.16, 1.20], peak: "spring housing market", dip: "winter market slowdown" },
  "Nonprofit":                    { m: [0.73, 0.79, 0.88, 0.88, 0.97, 0.98, 0.85, 0.96, 1.00, 1.08, 1.21, 1.40], peak: "year-end giving and Giving Tuesday", dip: "post-holiday donor fatigue" },
  "Pets & Animals":               { m: [0.78, 0.83, 0.91, 0.91, 0.98, 0.98, 0.88, 0.97, 1.00, 1.06, 1.13, 1.25], peak: "holiday pet gifting", dip: "post-holiday spending reset" },
  "Restaurants & Food Service":   { m: [0.78, 0.83, 0.91, 0.91, 0.97, 0.98, 0.90, 0.97, 1.00, 1.05, 1.13, 1.22], peak: "holiday dining season", dip: "post-holiday dining pullback" },
};

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

/** Returns seasonal CPA multiplier. 1.0 = baseline. Clamped 0.5-2.0. */
export function getSeasonalMultiplier(industryLabel, date = new Date()) {
  const entry = SEASONALITY[industryLabel];
  if (!entry) return 1.0;
  return Math.max(0.5, Math.min(2.0, entry.m[date.getMonth()]));
}

/** Returns human-readable seasonal context, or null if within normal range (0.90-1.05). */
export function getSeasonalContext(industryLabel, date = new Date()) {
  const entry = SEASONALITY[industryLabel];
  if (!entry) return null;
  const mult = entry.m[date.getMonth()];
  if (mult <= 1.05 && mult >= 0.90) return null;
  const pct = Math.round(Math.abs(mult - 1.0) * 100);
  const dir = mult > 1.0 ? "higher" : "lower";
  const reason = mult > 1.0 ? entry.peak : entry.dip;
  return `Ad costs in ${industryLabel} are typically ${pct}% ${dir} in ${MONTHS[date.getMonth()]} due to ${reason}`;
}
