/**
 * The Campaign Plan page's names for things the plan stores as keys.
 *
 * ⚠️ DISPLAY ONLY. The monitor fires on `watchConditions.js` and the game plan on
 * `buildGamePlan.js`, and their own strings still feed chat and the daily cron. This
 * file names those rows for a reader scanning a table: a short name, and a plain
 * line of what happens. A key missing here falls back to the stored text, so a new
 * condition or checkpoint still shows up, just in its longer wording.
 */

/** Which way a benchmark should move. Cost metrics win low, everything else wins high. */
export const BENCHMARK_BETTER = {
  roas: "higher",
  click: "higher",
  signup: "higher",
  purchase: "higher",
  atc: "higher",
  lpv: "higher",
  signup_to_paid: "higher",
  hook: "higher",
  hold_rate: "higher",
  cpm: "lower",
  cpc: "lower",
  // Neither direction is good. Too low means nobody has seen it twice, too high means
  // the same people are seeing it over and over, so the honest answer is the band itself.
  frequency: "in range",
};

/**
 * What each measure is, in words an owner already owns.
 *
 * ⚠️ THE STORED `display_name` IS THE INDUSTRY'S NAME FOR IT, NOT THE OWNER'S. "Cost per
 * 1k impressions", "Click-through rate (outbound)", "IC/ATC rate" are what the cited
 * sources call these, which is right for the citation and wrong for the page. Owner's
 * rule 2026-09-22: do not assume the user understands, clarity beats brevity. Anything
 * not named here falls back to the stored name rather than being hidden.
 */
export const BENCHMARK_PLAIN = {
  cpm: "Cost to show your ad 1,000 times",
  click: "Share of viewers who click through",
  cpc: "Cost for one visit to your site",
  lpv: "Share of clickers who actually arrive",
  atc: "Share of clickers who add to cart",
  purchase: "Share of clickers who buy",
  signup: "Share of visitors who sign up",
  signup_to_paid: "Share of signups who start paying",
  roas: "Money back per $1 spent",
  frequency: "Times one person sees your ad in a week",
  hook: "Share who watch the first 3 seconds",
  hold_rate: "Share who keep watching",
};
