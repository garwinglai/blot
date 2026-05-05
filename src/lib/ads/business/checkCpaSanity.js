/**
 * Sanity check for past-vs-industry funnel divergence.
 *
 * Flags when a user's past Meta funnel metrics diverge meaningfully from
 * industry benchmarks (>2× higher or <0.5× lower in either direction).
 * Doesn't clamp the recommendation — surfaces a knowledge statement so the
 * user understands why the blended number looks unusual and can decide
 * whether to trust it.
 *
 * Three reasons divergence happens:
 *   1. One-off campaign (influencer push, viral moment) → past won't repeat
 *   2. Niche audience advantage / disadvantage → past WILL repeat at this rate
 *   3. Data error / outlier → industry is closer to truth than past
 *
 * Blot can't tell which without a longer history. So instead of guessing,
 * we surface both the user-data recommendation and the industry-only
 * recommendation, and let the user pick the framing that fits their context.
 *
 * Pure function — no I/O, no benchmarks lookup. Caller passes in both
 * resolved values and we compute the anomaly statement.
 */

const DIVERGENCE_HIGH = 2.0;   // >2× = anomaly worth surfacing
const DIVERGENCE_LOW = 0.5;    // <0.5× = anomaly worth surfacing

/**
 * @typedef {Object} MetricPair
 * @property {number} userValue       — observed past value (cost cents OR rate %)
 * @property {number} industryValue   — industry benchmark equivalent
 * @property {string} kind            — "cost" (lower=better) or "rate" (higher=better)
 * @property {string} label           — human label e.g. "CTR", "CPM"
 */

/**
 * @typedef {Object} CpaSanityResult
 * @property {boolean} ok               — true when no anomalies surfaced
 * @property {Array<{
 *   metric: string,
 *   ratio: number,
 *   direction: "high" | "low",
 *   userValue: number,
 *   industryValue: number,
 *   statement: string,
 * }>} anomalies                        — flagged metrics, most divergent first
 */

/**
 * @param {Object} params
 * @param {MetricPair} [params.cpm]
 * @param {MetricPair} [params.ctr]
 * @param {MetricPair} [params.cvr]
 * @param {MetricPair} [params.cpa]
 * @param {number} [params.industryRecommendedDailyCents]  — industry-only Blot recommendation
 * @param {number} [params.userBlendedRecommendedDailyCents] — blended Blot recommendation
 * @returns {CpaSanityResult}
 */
export function checkCpaSanity({
  cpm,
  ctr,
  cvr,
  cpa,
  industryRecommendedDailyCents = null,
  userBlendedRecommendedDailyCents = null,
} = {}) {
  const candidates = [];
  if (cpm) candidates.push({ name: "CPM", ...cpm });
  if (ctr) candidates.push({ name: "CTR", ...ctr });
  if (cvr) candidates.push({ name: "CVR", ...cvr });
  if (cpa) candidates.push({ name: "CPA", ...cpa });

  const anomalies = [];
  for (const c of candidates) {
    if (!Number.isFinite(c.userValue) || !Number.isFinite(c.industryValue)) continue;
    if (c.userValue <= 0 || c.industryValue <= 0) continue;
    const ratio = c.userValue / c.industryValue;
    if (ratio >= DIVERGENCE_HIGH) {
      anomalies.push({
        metric: c.name,
        ratio,
        direction: "high",
        userValue: c.userValue,
        industryValue: c.industryValue,
        statement: buildStatement({
          name: c.name,
          ratio,
          direction: "high",
          kind: c.kind,
          industryRecommendedDailyCents,
          userBlendedRecommendedDailyCents,
        }),
      });
    } else if (ratio <= DIVERGENCE_LOW) {
      anomalies.push({
        metric: c.name,
        ratio,
        direction: "low",
        userValue: c.userValue,
        industryValue: c.industryValue,
        statement: buildStatement({
          name: c.name,
          ratio,
          direction: "low",
          kind: c.kind,
          industryRecommendedDailyCents,
          userBlendedRecommendedDailyCents,
        }),
      });
    }
  }

  // Surface only the most divergent anomaly — multiple flagged metrics on
  // the same recommendation is noisy and the underlying cause is usually
  // shared (one anomalous campaign skews multiple metrics).
  anomalies.sort((a, b) => {
    const aDist = Math.max(a.ratio, 1 / a.ratio);
    const bDist = Math.max(b.ratio, 1 / b.ratio);
    return bDist - aDist;
  });

  return {
    ok: anomalies.length === 0,
    anomalies: anomalies.slice(0, 1),
  };
}

function fmtCents(c) {
  if (!Number.isFinite(c)) return "$0";
  return `$${Math.round(c / 100).toLocaleString()}`;
}

function fmtPct(p) {
  if (!Number.isFinite(p)) return "0%";
  return `${p.toFixed(2)}%`;
}

function buildStatement({
  name, ratio, direction, kind,
  industryRecommendedDailyCents,
  userBlendedRecommendedDailyCents,
}) {
  const xMultiple = ratio >= 1 ? `${ratio.toFixed(1)}×` : `${(1 / ratio).toFixed(1)}× lower`;
  const isHigh = direction === "high";

  // Direction interpretation:
  //   cost metric (CPM, CPA): higher than industry = worse for the user
  //   rate metric (CTR, CVR):  higher than industry = better for the user
  const isAdvantage =
    (kind === "rate" && isHigh) || (kind === "cost" && !isHigh);

  const lead = isHigh
    ? `Your past ${name} is ${xMultiple} the industry average`
    : `Your past ${name} is ${xMultiple} the industry average`;

  const interpretation = isAdvantage
    ? "If your last campaign had a one-off boost (influencer, viral moment, narrow-audience win), this number won't repeat at scale — testing closer to industry is safer."
    : "If your last campaign had unusual conditions (broken pixel, audience mismatch), industry is the safer prior. If those conditions still apply, your blended number reflects reality.";

  let comparison = "";
  if (
    Number.isFinite(industryRecommendedDailyCents) &&
    Number.isFinite(userBlendedRecommendedDailyCents) &&
    industryRecommendedDailyCents > 0 &&
    userBlendedRecommendedDailyCents > 0 &&
    industryRecommendedDailyCents !== userBlendedRecommendedDailyCents
  ) {
    comparison = ` At industry standards Blot would recommend ${fmtCents(industryRecommendedDailyCents)} a day; with your data, Blot recommends ${fmtCents(userBlendedRecommendedDailyCents)} a day.`;
  }

  return `${lead}.${comparison} ${interpretation}`;
}

// Helpers exported for tests / direct callers that want to format individual
// values without rebuilding the metric pair shape.
export const _internal = { fmtCents, fmtPct };
