/**
 * Structured decision_whys — deterministic rationale for every major plan decision.
 *
 * Replaces the old LLM-generated prose strings (educationPlaybook.getDecisionWhyTemplates)
 * with structured data: enums, actual numbers, and thresholds. The UI renders these
 * as expandable "why Blot chose this" rows backed by real math.
 *
 * All inputs come from prior computation steps in proposePlanDocument / patchPlanFromIntake.
 */

/**
 * @param {Object} params
 * @param {string} params.objective - Blot-normalized: SALES, LEADS, TRAFFIC, etc.
 * @param {Object} params.optimizationEventDetail - From computeBudgetImpact
 * @param {Object} params.viability - From learningPhaseViabilityCheck
 * @param {Object} params.structure - From buildCampaignStructure
 * @param {Object|null} params.audienceConfig - From buildAudienceConfig
 * @param {number} params.dailyBudgetCents
 * @param {number|null} params.targetCpaCents
 * @param {Object} params.creativeCapacity - From computeCreativeCapacity
 * @param {string} params.refreshCadence - From BUDGET_TIERS
 * @param {Object} params.predictions - From computeProfitabilityCheck
 * @returns {Object} Structured decision_whys
 */
export function buildDecisionWhys({
  objective,
  optimizationEventDetail,
  viability,
  structure,
  audienceConfig,
  dailyBudgetCents,
  targetCpaCents,
  creativeCapacity,
  refreshCadence,
  predictions,
}) {
  const adSets = structure?.ad_sets || [];

  return {
    objective: buildObjectiveWhy(objective, viability, predictions),
    optimization_event: buildOptimizationEventWhy(optimizationEventDetail),
    audience: buildAudienceWhy(adSets, audienceConfig, dailyBudgetCents, targetCpaCents),
    budget_split: buildBudgetSplitWhy(adSets, audienceConfig),
    creative_capacity: buildCreativeCapacityWhy(creativeCapacity),
    refresh_cadence: {
      cadence: refreshCadence,
      reason: "fatigue_prevention",
    },
  };
}

function buildObjectiveWhy(objective, viability, predictions) {
  const result = {
    chosen: objective,
    reason: "user_selected",
  };

  if (viability) {
    result.learning_phase_risk = viability.risk || viability.learningPhaseRisk || null;
    result.weekly_events_projected = viability.weeklyEvents || null;
    result.events_threshold = 50;
  }

  if (predictions?.verdict) {
    result.profitability_verdict = predictions.verdict;
  }

  return result;
}

function buildOptimizationEventWhy(detail) {
  if (!detail) {
    return { chosen: "PURCHASE", reason: "default", alternative: null };
  }

  return {
    chosen: detail.chosen,
    alternative: detail.chosen === "PURCHASE" ? "ADD_TO_CART" : "PURCHASE",
    reason: detail.reason,
    weekly_events_purchase: detail.weekly_purchases,
    weekly_events_atc: detail.weekly_atc,
    switched_from_purchase: detail.switched_from_purchase || false,
  };
}

function buildAudienceWhy(adSets, audienceConfig, dailyBudgetCents, targetCpaCents) {
  const hasLookalike = audienceConfig?.lookalike?.viable === true;
  const hasRetargeting = audienceConfig?.retargeting?.eligible === true;

  let reason = "broad_only";
  if (hasLookalike && hasRetargeting) reason = "full_funnel";
  else if (hasLookalike) reason = "lookalike_viable";
  else if (hasRetargeting) reason = "retargeting_viable";

  const result = {
    ad_set_count: adSets.length,
    reason,
    budget_per_set_daily_cents: adSets.length > 0
      ? Math.round(dailyBudgetCents / adSets.length)
      : dailyBudgetCents,
  };

  if (hasLookalike) {
    result.lookalike_tier = audienceConfig.lookalike.tier || "useful";
    result.lookalike_match_count = audienceConfig.lookalike.matchCount || null;
  }

  if (targetCpaCents) {
    result.min_budget_for_learning_cents = Math.round(targetCpaCents * 50 / 7);
  }

  return result;
}

function buildBudgetSplitWhy(adSets, audienceConfig) {
  if (adSets.length <= 1) {
    return {
      cold_pct: 100,
      lookalike_pct: 0,
      retargeting_pct: 0,
      reason: "single_ad_set",
    };
  }

  const cold = adSets.find(s => s.audience_type === "cold");
  const look = adSets.find(s => s.audience_type === "lookalike");
  const ret = adSets.find(s => s.audience_type === "retargeting");

  return {
    cold_pct: cold?.budget_split_pct || 0,
    lookalike_pct: look?.budget_split_pct || 0,
    retargeting_pct: ret?.budget_split_pct || 0,
    reason: buildSplitReason(audienceConfig),
  };
}

function buildSplitReason(audienceConfig) {
  const parts = [];
  if (audienceConfig?.lookalike?.viable) {
    parts.push(`lookalike_${audienceConfig.lookalike.tier || "useful"}`);
  }
  if (audienceConfig?.retargeting?.eligible) {
    parts.push("retargeting_eligible");
  }
  parts.push("budget_sufficient");
  return parts.join("_");
}

function buildCreativeCapacityWhy(capacity) {
  if (!capacity) return { total_creatives: 2, reason: "default" };

  return {
    total_creatives: capacity.total_creatives,
    suggested_angles: capacity.suggested_angles,
    variants_per_angle: capacity.variants_per_angle,
    spend_per_creative_daily_cents: capacity.spend_per_creative_daily_cents,
    confidence: capacity.confidence,
    reason: capacity.confidence === "tight" ? "budget_constrained" : "budget_supports",
  };
}
