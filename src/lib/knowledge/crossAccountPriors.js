/*
 * Aggregate campaign_knowledge into priors for a user who has no history of
 * their own — the cold start every new account hits today, where the only
 * available numbers are the hardcoded benchmarks in objectiveProfiles.js.
 *
 * Never a replacement for the user's own learnings. It is read ONLY when they
 * have none, and it is labeled as cross-account so the LLM can weigh it as the
 * weaker evidence it is.
 */

// Below this, a "prior" is one stranger's campaign wearing a lab coat. Three is
// still thin, but it is the point where a single outlier stops being the answer.
export const MIN_SAMPLE = 3;

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

const nums = (rows, key) => rows.map((r) => r[key]).filter((v) => typeof v === "number" && isFinite(v));

/** Count angle labels across rows, most frequent first. */
function rankAngles(rows, key) {
  const counts = new Map();
  for (const row of rows) {
    for (const angle of row[key] || []) {
      const label = typeof angle === "string" ? angle : angle?.angle || angle?.label;
      if (label) counts.set(label, (counts.get(label) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([angle, campaigns]) => ({ angle, campaigns }));
}

/**
 * @param {object[]} rows — campaign_knowledge rows already filtered to a context
 * @returns {object|null} null below MIN_SAMPLE, so a thin sample reads as "no
 *   prior" rather than a confident wrong number.
 */
export function buildCrossAccountPriors(rows = []) {
  if (rows.length < MIN_SAMPLE) return null;

  // Rates are re-derived from summed counts, never averaged from per-campaign
  // rates — a $50 campaign and a $5,000 one do not get an equal vote.
  const spend = nums(rows, "spend_cents").reduce((a, b) => a + b, 0);
  const results = nums(rows, "result_count").reduce((a, b) => a + b, 0);
  const clicks = nums(rows, "clicks").reduce((a, b) => a + b, 0);
  const impressions = nums(rows, "impressions").reduce((a, b) => a + b, 0);

  return {
    source: "cross_account",
    campaigns: rows.length,
    // Pooled, not averaged.
    cpa_cents: results > 0 ? Math.round(spend / results) : null,
    ctr_pct: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : null,
    cvr_pct: clicks > 0 ? Number(((results / clicks) * 100).toFixed(2)) : null,
    // Median resists the one campaign that got lucky.
    median_roas: median(nums(rows, "roas")),
    median_days_with_data: median(nums(rows, "days_with_data")),
    winning_angles: rankAngles(rows, "winning_angles"),
    losing_angles: rankAngles(rows, "losing_angles"),
  };
}
