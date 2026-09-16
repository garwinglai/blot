/**
 * The Campaign Plan page's names for things the plan stores as keys.
 *
 * ⚠️ DISPLAY ONLY. The monitor fires on `watchConditions.js` and the game plan on
 * `buildGamePlan.js`, and their own strings still feed chat and the daily cron. This
 * file names those rows for a reader scanning a table: a short name, and a plain
 * line of what happens. A key missing here falls back to the stored text, so a new
 * condition or checkpoint still shows up, just in its longer wording.
 */

/** Checkpoint `type` → the row on the timeline table. */
export const CHECKPOINT_COPY = {
  launch_health: { name: "Launch check", check: "Ads are live, the pixel fires and the budget is spending." },
  early_signal: { name: "Early signal", check: "Every ad is getting impressions." },
  learning_review: { name: "First read", check: "First honest look at cost per result. Testing ends here." },
  audience_comparison: { name: "Audience comparison", check: "Cold audiences against lookalikes." },
  strategy_decision: { name: "Decision", check: "Stop what is behind, back what is working, or refresh the creative." },
  mid_flight_review: { name: "Mid-flight review", check: "Signs of creative fatigue, and a refresh if they show." },
  wrap_up: { name: "Wrap-up", check: "Final numbers, and what the campaign taught." },
};

/**
 * Watch condition `key` → its row on the monitoring table. `category` sets the dot
 * colour and the sort: delivery first, because a campaign that is not running makes
 * every other check moot.
 *
 * `recommends` is null where the stored decision depends on the plan's own numbers
 * (the deadline call leans on projected cost against break-even), so the table
 * shows that decision rather than a flattened one.
 */
export const WATCH_COPY = {
  dormant: { name: "Stopped delivering", category: "delivery", recommends: "Check the budget, schedule and account status." },
  no_conversions: { name: "No results", category: "delivery", recommends: "Check the pixel fires and the landing page converts." },
  weekly_volume: { name: "Low volume", category: "delivery", recommends: "Widen the audience or raise the budget." },
  metric_anomaly: { name: "Cost spike", category: "spend", recommends: "Find what shifted: the auction, the audience or the creative." },
  break_even: { name: "Above break-even", category: "spend", recommends: "Fix the funnel or stop the campaign." },
  cost_per_result: { name: "Cost per result too high", category: "spend", recommends: "Reassess targeting or creative." },
  budget_pace: { name: "Overspending", category: "spend", recommends: "Lower the daily budget or extend the end date." },
  budget_underdelivery: { name: "Underspending", category: "spend", recommends: "Widen targeting or lower the budget so the test spends." },
  fatigue: { name: "Creative fatigue", category: "creative", recommends: "Refresh the creative." },
  deadline_approaching: { name: "End date", category: "schedule", recommends: null },
};

export const WATCH_CATEGORY_ORDER = ["delivery", "spend", "creative", "schedule"];

/** Which way a benchmark should move. Cost metrics win low, everything else wins high. */
export const BENCHMARK_BETTER = {
  roas: "higher",
  click: "higher",
  signup: "higher",
  purchase: "higher",
  cpm: "lower",
  cpc: "lower",
};
