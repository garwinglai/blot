/**
 * Phase 4C: turn accumulated product_learnings into decisional inputs for the
 * next campaign plan.
 *
 * Inputs: pastLearnings rows (already filtered to completed/early-stop), the
 * break-even CPA for the new campaign, and the Meta objective.
 *
 * Outputs (all nullable — caller handles the absence gracefully):
 *   - expectedCpaCents: Bayesian blend of historical actual CPA with break-even,
 *     using the same 50-event half-point as rollupMetricsFromCampaigns. Confidence
 *     multipliers downweight rows that were still in Meta's learning phase or
 *     were early-stopped.
 *   - expectedCpaConfidence: "high" | "med" | "low" | null
 *   - suggestedAngle + suggestedAngleRationale: the angle most recently associated
 *     with a hit-target campaign for this product, excluding angles that were in
 *     the most-recent decisive loser.
 *   - audiencePriorities: ranked list of prior winning audience types, with
 *     decisive losers excluded. Consumed by buildAudienceConfig.
 *   - learningSummary: small payload the plan brief can render verbatim, with
 *     real numbers (no fabricated percentages).
 *
 * Confidence multipliers — multiplied against each row's event count before the
 * Bayesian blend, and used to pick the final confidence label:
 *   SUCCESS (exited learning):     1.00
 *   LEARNING (still exploring):    0.50
 *   LEARNING_LIMITED (stuck):      0.25
 *   early-stop rows:               0.25 regardless of learning_status
 *
 * Decisive loser filter: rows with variance.cpa_pct > 50 (CPA came in >50% over
 * break-even) are excluded from the CPA blend and their angle/audience is
 * excluded from the suggestion lists. They still count for the user-facing
 * summary ("1 of 3 past campaigns was a hard loser") — honesty matters.
 */

import { bayesianPastWeight } from "./rollupMetricsFromCampaigns";

const CONFIDENCE_MULTIPLIERS = {
  SUCCESS: 1.0,
  ACTIVE: 1.0, // Meta also reports "ACTIVE" post-learning
  LEARNING: 0.5,
  LEARNING_LIMITED: 0.25,
  null: 0.5, // Unknown — pessimistic default, treat like LEARNING
};

const EARLY_STOP_MULTIPLIER = 0.25;
const DECISIVE_LOSER_CPA_VARIANCE_PCT = 50;

function rowConfidenceMultiplier(learningRow) {
  if (learningRow.blot_assessment === "complete_early_stop") {
    return EARLY_STOP_MULTIPLIER;
  }
  const status = learningRow.actual_metrics?.learning_status;
  if (status in CONFIDENCE_MULTIPLIERS) return CONFIDENCE_MULTIPLIERS[status];
  return CONFIDENCE_MULTIPLIERS.null;
}

function isDecisiveLoser(learningRow) {
  const cpaPct = learningRow.variance?.cpa_pct;
  return typeof cpaPct === "number" && cpaPct > DECISIVE_LOSER_CPA_VARIANCE_PCT;
}

function confidenceLabel(effectivePastWeight, totalWeightedEvents, allSuccess) {
  if (effectivePastWeight <= 0 || totalWeightedEvents <= 0) return null;
  if (totalWeightedEvents >= 100 && allSuccess) return "high";
  if (totalWeightedEvents >= 30) return "med";
  return "low";
}

/**
 * @param {Array} pastLearnings - product_learnings rows, ordered most-recent first
 * @param {Object} opts
 * @param {number|null} opts.breakEvenCpaCents - Break-even CPA for the new campaign
 * @param {string|null} [opts.objective] - Meta objective (reserved — future filtering)
 * @returns {{
 *   expectedCpaCents: number|null,
 *   expectedCpaConfidence: "high"|"med"|"low"|null,
 *   suggestedAngle: string|null,
 *   suggestedAngleRationale: string|null,
 *   audiencePriorities: Array<{ audience_type: string, avg_cpa_cents: number, campaigns: number }>,
 *   learningSummary: {
 *     campaign_count: number,
 *     completed_count: number,
 *     early_stopped_count: number,
 *     decisive_loser_count: number,
 *     best_cpa_cents: number|null,
 *     best_cpa_angle: string|null,
 *     most_recent_cpa_cents: number|null,
 *     cost_label: string,
 *   }
 * }}
 */
export function applyProductLearnings(pastLearnings, opts = {}) {
  const empty = {
    expectedCpaCents: null,
    expectedCpaConfidence: null,
    suggestedAngle: null,
    suggestedAngleRationale: null,
    audiencePriorities: [],
    learningSummary: null,
  };

  if (!pastLearnings?.length) return empty;

  const { breakEvenCpaCents } = opts;
  const rows = pastLearnings.filter((r) => r?.actual_metrics?.cpa_cents);

  // Bucket rows for summary counts
  const completedRows = rows.filter((r) => r.blot_assessment === "complete");
  const earlyStoppedRows = rows.filter((r) => r.blot_assessment === "complete_early_stop");
  const decisiveLosers = rows.filter(isDecisiveLoser);

  // Rows that contribute to CPA blend: exclude decisive losers from the math
  // (they can still influence the summary). Confidence multiplier is applied to events.
  const blendRows = rows.filter((r) => !isDecisiveLoser(r));

  // ── Bayesian CPA blend ──
  let expectedCpaCents = null;
  let expectedCpaConfidence = null;
  let effectivePastWeight = 0;

  if (blendRows.length > 0 && breakEvenCpaCents) {
    let weightedEventTotal = 0;
    let weightedCpaNumerator = 0;

    for (const r of blendRows) {
      const rawEvents = r.actual_metrics?.conversions || 0;
      const mult = rowConfidenceMultiplier(r);
      const effectiveEvents = rawEvents * mult;
      const cpa = r.actual_metrics.cpa_cents;
      weightedEventTotal += effectiveEvents;
      weightedCpaNumerator += cpa * effectiveEvents;
    }

    if (weightedEventTotal > 0) {
      const pastCpaAvg = weightedCpaNumerator / weightedEventTotal;
      effectivePastWeight = bayesianPastWeight(weightedEventTotal);
      expectedCpaCents = Math.round(
        pastCpaAvg * effectivePastWeight + breakEvenCpaCents * (1 - effectivePastWeight),
      );
      const allSuccess = blendRows.every(
        (r) => r.actual_metrics?.learning_status === "SUCCESS"
          || r.actual_metrics?.learning_status === "ACTIVE",
      );
      expectedCpaConfidence = confidenceLabel(effectivePastWeight, weightedEventTotal, allSuccess);
    }
  }

  // ── Suggested angle ──
  // Pick the angle from the completed campaign with the lowest CPA (excluding
  // decisive losers). Also exclude any angle that appears in the MOST-RECENT
  // decisive loser's losing_angles — if it just lost hard, don't re-run it.
  let suggestedAngle = null;
  let suggestedAngleRationale = null;
  let bestCpaCents = null;
  let bestCpaAngle = null;

  const mostRecentDecisiveLoser = decisiveLosers[0]; // most-recent-first ordering
  const excludedAngles = new Set(mostRecentDecisiveLoser?.winning_angles || []);

  const sortedByCpa = [...blendRows]
    .filter((r) => r.winning_angles?.length > 0 && r.actual_metrics?.cpa_cents > 0)
    .sort((a, b) => a.actual_metrics.cpa_cents - b.actual_metrics.cpa_cents);

  for (const r of sortedByCpa) {
    const candidate = r.winning_angles.find((a) => !excludedAngles.has(a));
    if (candidate) {
      suggestedAngle = candidate;
      bestCpaCents = r.actual_metrics.cpa_cents;
      bestCpaAngle = candidate;
      suggestedAngleRationale = `Won last time with CPA $${Math.round(bestCpaCents / 100)}`;
      break;
    }
  }

  // ── Audience priorities ──
  // Across all completed blend rows, collect audience_insights.winning_audiences.
  // Group by audience_type, weight-average their CPAs, exclude decisive losers.
  const audienceAgg = new Map(); // audience_type → { totalWeightedCpa, totalEvents, campaigns }
  for (const r of blendRows) {
    const winners = r.audience_insights?.winning_audiences || [];
    const mult = rowConfidenceMultiplier(r);
    for (const a of winners) {
      if (!a.audience_type || !a.cpa_cents) continue;
      const events = (a.conversions || 0) * mult;
      if (events <= 0) continue;
      const existing = audienceAgg.get(a.audience_type) || { weightedCpa: 0, events: 0, campaigns: 0 };
      existing.weightedCpa += a.cpa_cents * events;
      existing.events += events;
      existing.campaigns += 1;
      audienceAgg.set(a.audience_type, existing);
    }
  }

  // Collect decisive-loser audience types to exclude
  const losingAudienceTypes = new Set();
  for (const r of decisiveLosers) {
    const losers = r.audience_insights?.losing_audiences || [];
    for (const a of losers) {
      if (a.audience_type) losingAudienceTypes.add(a.audience_type);
    }
  }

  const audiencePriorities = [...audienceAgg.entries()]
    .filter(([type]) => !losingAudienceTypes.has(type))
    .map(([audience_type, agg]) => ({
      audience_type,
      avg_cpa_cents: Math.round(agg.weightedCpa / agg.events),
      campaigns: agg.campaigns,
    }))
    .sort((a, b) => a.avg_cpa_cents - b.avg_cpa_cents);

  // ── Learning summary ──
  const costLabel = opts.objective === "OUTCOME_LEADS" ? "CPL"
    : opts.objective === "OUTCOME_TRAFFIC" ? "CPC"
    : "CPA";

  const mostRecentCpaCents = rows[0]?.actual_metrics?.cpa_cents || null;

  const learningSummary = {
    campaign_count: rows.length,
    completed_count: completedRows.length,
    early_stopped_count: earlyStoppedRows.length,
    decisive_loser_count: decisiveLosers.length,
    best_cpa_cents: bestCpaCents,
    best_cpa_angle: bestCpaAngle,
    most_recent_cpa_cents: mostRecentCpaCents,
    cost_label: costLabel,
  };

  return {
    expectedCpaCents,
    expectedCpaConfidence,
    suggestedAngle,
    suggestedAngleRationale,
    audiencePriorities,
    learningSummary,
  };
}
