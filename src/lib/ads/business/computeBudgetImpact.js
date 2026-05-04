/**
 * Continuous budget impact calculator for the budget slider.
 * Takes an arbitrary daily budget and returns projected outcomes.
 * Pure function — no API calls.
 *
 * KEY CHANGE (2026-04-03): Uses industry benchmark CPA as the cost estimate
 * (what Meta will likely charge), NOT break-even CPA (price × margin).
 * Break-even CPA is now a separate profitability signal.
 *
 * KEY CHANGE (2026-05-03): For Sales objective, switched from
 * `priceCents / industry_avg_roas` to funnel-derived CPA via
 * `projectCpaFromFunnel` (CPM ÷ CTR × CVR). The price/avg_roas formula was
 * circular — it assumed the user would automatically match industry-average
 * ROAS at any budget, which is unfounded. Funnel math reflects how Meta
 * actually charges (per impression) and converts (CTR/CVR), so the
 * recommendation now matches what the plan generator shows.
 *
 * Composes primitives from industryBenchmarks and objectivePlacementPlaybook.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { OBJECTIVE_BUDGET_KNOWLEDGE, EVENT_NAMES } from "@/playbooks/objectivePlacementPlaybook";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";
import { computePhasedPlan } from "@/playbooks/budgetPacingPlaybook";
import { blendPastCPA } from "@/lib/ads/business/pastCampaignBlending";
import { projectCpaFromFunnel } from "@/lib/ads/business/mathHelpers";

/**
 * Pull funnel inputs (CPM, CTR, CVR) from a benchmarks object and project
 * Sales CPA via the shared funnel helper. Used by both budget-impact and
 * recommended-budget paths so they stay aligned.
 *
 * Returns { cpaCents, source } when funnel inputs are present, else null.
 * source = "funnel_cascade" when any cascade-resolved field was used,
 * "funnel_industry" when only legacy pooled benchmarks were available.
 */
function projectSalesCpaFromBenchmarks(benchmarks) {
  if (!benchmarks) return null;
  const cpmCents = benchmarks.cpm_low_cents != null && benchmarks.cpm_high_cents != null
    ? Math.round((benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2)
    : null;
  const ctrPct = benchmarks.ctr_pct ?? null;
  const cvrPct = benchmarks.conversion_rate_pct ?? null;
  const cpa = projectCpaFromFunnel({ cpmCents, ctrPct, cvrPct });
  if (cpa == null) return null;
  return {
    cpaCents: cpa,
    source: benchmarks._fromCascade ? "funnel_cascade" : "funnel_industry",
  };
}

const LEARNING_PHASE_EVENTS = 50;

/**
 * @param {Object} params
 * @param {number} params.dailyCents — daily budget in cents
 * @param {string} params.objectiveKey — e.g. "OUTCOME_SALES"
 * @param {number|null} params.marginPercent — product margin (from selected product)
 * @param {number|null} params.priceCents — product price (from selected product)
 * @param {string|null} params.industryCategory
 * @returns {{ estimatedWeeklyEvents: number, daysToExitLearning: number|null, costPerEventCents: number, breakEvenCpaCents: number|null, profitabilityStatus: "profitable"|"breakeven"|"unprofitable"|null, learningStatus: "exits"|"slow"|"stuck", blotRecommendedDailyCents: number, blotRecommendedReason: string }}
 */
export function computeBudgetImpact({
  dailyCents,
  objectiveKey = "OUTCOME_SALES",
  marginPercent = null,
  priceCents = null,
  industryCategory = null,
  pastCampaignData = null,
  resolvedBenchmarks = null,
}) {
  if (!dailyCents || dailyCents <= 0) {
    return {
      estimatedWeeklyEvents: 0,
      daysToExitLearning: null,
      costPerEventCents: 0,
      cpaSource: null,
      breakEvenCpaCents: null,
      profitabilityStatus: null,
      learningStatus: "stuck",
      blotRecommendedDailyCents: 0,
      blotRecommendedReason: "",
    };
  }

  const knowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective?.[objectiveKey];
  const legacy = lookupIndustryBenchmarks(industryCategory);
  // Cascade-resolved benchmarks (Layer 1 platform > Layer 2 sourced) take
  // precedence over the legacy pooled lookup when the caller passes them in.
  // overlayBench reads resolved first, falls back to legacy field-by-field.
  const benchmarks = overlayBench(resolvedBenchmarks, legacy);

  // Estimated cost per event — what Meta will likely charge.
  // For Sales: funnel math (CPM ÷ CTR × CVR) is the honest projection. The
  // earlier `priceCents / avg_roas` formula was circular — it assumed the
  // user would automatically hit industry-average ROAS at any budget.
  // Leads/Traffic still use CPL/CPC direct benchmarks (those ARE the cost
  // per event for those objectives, no funnel translation needed).
  let costPerEventCents;
  let cpaSource = benchmarks._fromCascade ? "blot_platform_cascade" : "industry_benchmark";
  if (objectiveKey === "OUTCOME_SALES") {
    const funnel = projectSalesCpaFromBenchmarks(benchmarks);
    if (funnel) {
      costPerEventCents = funnel.cpaCents;
      cpaSource = funnel.source;
    } else if (benchmarks?.cpa_cents) {
      costPerEventCents = benchmarks.cpa_cents;
    } else {
      costPerEventCents = 3800;
    }
  } else if (objectiveKey === "OUTCOME_TRAFFIC") {
    costPerEventCents = benchmarks?.cpc_cents || 80;
  } else if (objectiveKey === "OUTCOME_LEADS") {
    costPerEventCents = benchmarks?.cpl_cents || 2800;
  } else if (objectiveKey === "OUTCOME_AWARENESS") {
    costPerEventCents = benchmarks?.cpm_awareness_cents || 750;
  } else if (objectiveKey === "OUTCOME_ENGAGEMENT") {
    costPerEventCents = benchmarks?.cpe_cents || 10;
  } else if (objectiveKey === "OUTCOME_APP_PROMOTION") {
    costPerEventCents = benchmarks?.cpi_cents || 300;
  } else {
    costPerEventCents = knowledge?.typicalCostPerEventCents || 3800;
  }

  if (costPerEventCents <= 0) costPerEventCents = 1;

  // Seasonal adjustment — what Meta charges fluctuates by month.
  const seasonalMultiplier = getSeasonalMultiplier(industryCategory);
  costPerEventCents = Math.round(costPerEventCents * seasonalMultiplier);

  // Past campaign data blending — use real data when available, skip on objective mismatch.
  if (pastCampaignData && (pastCampaignData.eventCpaCents || pastCampaignData.purchaseCpaCents)) {
    const matchesObjective = !pastCampaignData.objectiveKey || pastCampaignData.objectiveKey === objectiveKey;
    if (matchesObjective) {
      const blended = blendPastCPA({
        pastCpaCents: pastCampaignData.eventCpaCents ?? pastCampaignData.purchaseCpaCents,
        eventCount: pastCampaignData.eventCount ?? pastCampaignData.purchaseCount,
        dataAgeDays: pastCampaignData.dataAgeDays,
        industryBenchmarkCpaCents: costPerEventCents,
        objectiveKey,
      });
      costPerEventCents = blended.blendedCpaCents;
      cpaSource = "past_campaign_blend";
    } else {
      cpaSource = "industry_benchmark_mismatch";
    }
  }

  // Break-even CPA: max you can spend per sale and still profit (Sales only).
  // This is a profitability threshold, NOT a cost estimate.
  let breakEvenCpaCents = null;
  if (objectiveKey === "OUTCOME_SALES" && marginPercent && priceCents) {
    breakEvenCpaCents = Math.round(priceCents * (marginPercent / 100));
  }

  // Profitability signal: is the industry CPA within your margins?
  let profitabilityStatus = null;
  if (breakEvenCpaCents && objectiveKey === "OUTCOME_SALES") {
    if (costPerEventCents <= breakEvenCpaCents * 0.9) {
      profitabilityStatus = "profitable";
    } else if (costPerEventCents <= breakEvenCpaCents) {
      profitabilityStatus = "breakeven";
    } else {
      profitabilityStatus = "unprofitable";
    }
  }

  const weeklyBudget = dailyCents * 7;
  const estimatedWeeklyEvents = Math.round((weeklyBudget / costPerEventCents) * 10) / 10;

  // Days to exit learning: need 50 events
  let daysToExitLearning = null;
  if (costPerEventCents > 0 && dailyCents > 0) {
    const eventsPerDay = dailyCents / costPerEventCents;
    daysToExitLearning = eventsPerDay > 0 ? Math.ceil(LEARNING_PHASE_EVENTS / eventsPerDay) : null;
  }

  // Learning status
  let learningStatus;
  if (estimatedWeeklyEvents >= LEARNING_PHASE_EVENTS) {
    learningStatus = "exits";
  } else if (estimatedWeeklyEvents >= LEARNING_PHASE_EVENTS * 0.5) {
    learningStatus = "slow";
  } else {
    learningStatus = "stuck";
  }

  const STATUS_LABELS = { exits: "Ads fully optimized", slow: "Ads improving", stuck: "Limited data" };
  const statusLabel = STATUS_LABELS[learningStatus];

  // Blot's recommended budget = enough for 50 events/week at industry CPA
  const blotRecommendedDailyCents = Math.ceil((LEARNING_PHASE_EVENTS * costPerEventCents) / 7);
  const eventName = EVENT_NAMES[objectiveKey] || "events";
  const blotRecommendedReason = `$${Math.round(blotRecommendedDailyCents / 100)}/day targets 50 ${eventName}/week, enough for Meta to optimize`;

  return {
    estimatedWeeklyEvents,
    daysToExitLearning,
    costPerEventCents,
    cpaSource,
    seasonalMultiplier,
    breakEvenCpaCents,
    profitabilityStatus,
    learningStatus,
    statusLabel,
    blotRecommendedDailyCents,
    blotRecommendedReason,
  };
}

/**
 * Compute a full test plan from a total budget.
 * Uses phased pacing: Phase 1 (learning) + optional remaining runway.
 *
 * @param {Object} params
 * @param {number} params.totalBudgetCents
 * @param {string} [params.objectiveKey]
 * @param {number|null} [params.marginPercent]
 * @param {number|null} [params.priceCents]
 * @param {string|null} [params.industryCategory]
 * @returns {{ totalBudgetCents: number, dailyCents: number, durationDays: number, budgetType: string, label: string, impact: Object, phasedPlan: Object }}
 */
export function computeTestPlan({
  totalBudgetCents,
  objectiveKey = "OUTCOME_SALES",
  marginPercent = null,
  priceCents = null,
  industryCategory = null,
  pastCampaignData = null,
}) {
  if (!totalBudgetCents || totalBudgetCents <= 0) {
    const impact = computeBudgetImpact({ dailyCents: 0, objectiveKey, marginPercent, priceCents, industryCategory, pastCampaignData });
    return { totalBudgetCents: 0, dailyCents: 0, durationDays: 7, budgetType: "lifetime", label: "$0 over 7 days", impact };
  }

  const phasedPlan = computePhasedPlan({ totalBudgetCents, objectiveKey, marginPercent, priceCents, industryCategory, pastCampaignData });
  const dailyCents = phasedPlan.phase1.dailyCents;
  const durationDays = phasedPlan.phase1.durationDays + (phasedPlan.remaining?.durationDays || 0);
  const impact = computeBudgetImpact({ dailyCents, objectiveKey, marginPercent, priceCents, industryCategory, pastCampaignData });

  const fmt = (c) => `$${Math.round(c / 100).toLocaleString()}`;
  const label = `${fmt(totalBudgetCents)} over ${durationDays} days (${fmt(dailyCents)}/day)`;

  return { totalBudgetCents, dailyCents, durationDays, budgetType: "lifetime", label, impact, phasedPlan };
}

/**
 * Compute Blot's recommended total test budget from product economics.
 * Target: Phase 1 cost (50 events at seasonally adjusted CPA).
 * Blends with past CPA when the user has historical data for this objective.
 */
export function computeRecommendedTotalBudget({
  objectiveKey = "OUTCOME_SALES",
  marginPercent = null,
  priceCents = null,
  industryCategory = null,
  pastCampaignData = null,
  resolvedBenchmarks = null,
}) {
  const legacy = lookupIndustryBenchmarks(industryCategory);
  const benchmarks = overlayBench(resolvedBenchmarks, legacy);
  let costPerEventCents;
  let cpaSource = "industry_benchmark";
  let priceCentsUsed = null;
  let avgRoasUsed = null;
  if (objectiveKey === "OUTCOME_SALES") {
    // Funnel-derived CPA is the honest projection. Replaces the prior
    // `priceCents / avg_roas` formula. Same shared helper drives the plan's
    // computeProfitabilityCheck — intake recommendation now matches plan.
    const funnel = projectSalesCpaFromBenchmarks(benchmarks);
    if (funnel) {
      costPerEventCents = funnel.cpaCents;
      cpaSource = funnel.source;
    } else if (benchmarks?.cpa_cents) {
      costPerEventCents = benchmarks.cpa_cents;
    } else {
      costPerEventCents = 3800;
    }
  } else if (objectiveKey === "OUTCOME_TRAFFIC") {
    costPerEventCents = benchmarks?.cpc_cents || 80;
  } else if (objectiveKey === "OUTCOME_LEADS") {
    costPerEventCents = benchmarks?.cpl_cents || 2800;
  } else if (objectiveKey === "OUTCOME_AWARENESS") {
    costPerEventCents = benchmarks?.cpm_awareness_cents || 750;
  } else if (objectiveKey === "OUTCOME_ENGAGEMENT") {
    costPerEventCents = benchmarks?.cpe_cents || 10;
  } else if (objectiveKey === "OUTCOME_APP_PROMOTION") {
    costPerEventCents = benchmarks?.cpi_cents || 300;
  } else {
    costPerEventCents = 3800;
  }

  const seasonalMultiplier = getSeasonalMultiplier(industryCategory);
  costPerEventCents = Math.round(costPerEventCents * seasonalMultiplier);

  // Capture the pre-blend industry-only number so the UI can show users where
  // the final CPA actually came from. Without this the reasoning card claims
  // "Your past CPA: $X" when X is really a blended number.
  const industryCpaCents = costPerEventCents;
  let rawPastCpaCents = null;
  let pastWeight = 0;

  // Blend with past CPA when available and objectives match. Same logic as
  // computeBudgetImpact so the recommendation is calibrated from the user's
  // own data when they have it.
  if (pastCampaignData && (pastCampaignData.eventCpaCents || pastCampaignData.purchaseCpaCents)) {
    const matchesObjective = !pastCampaignData.objectiveKey || pastCampaignData.objectiveKey === objectiveKey;
    if (matchesObjective) {
      rawPastCpaCents = pastCampaignData.eventCpaCents ?? pastCampaignData.purchaseCpaCents;
      const blended = blendPastCPA({
        pastCpaCents: rawPastCpaCents,
        eventCount: pastCampaignData.eventCount ?? pastCampaignData.purchaseCount,
        dataAgeDays: pastCampaignData.dataAgeDays,
        industryBenchmarkCpaCents: costPerEventCents,
        objectiveKey,
      });
      costPerEventCents = blended.blendedCpaCents;
      pastWeight = blended.pastWeight;
      cpaSource = "past_campaign_blend";
    }
  }

  const TARGET_EVENTS = 50;
  const totalBudgetCents = TARGET_EVENTS * costPerEventCents;
  const eventName = EVENT_NAMES[objectiveKey] || "events";
  const reason = `50 ${eventName} at $${Math.round(costPerEventCents / 100)} each, enough for Meta to exit learning phase.`;

  return {
    totalBudgetCents,
    costPerEventCents,
    cpaSource,
    seasonalMultiplier,
    targetEvents: TARGET_EVENTS,
    reason,
    industryCpaCents,
    rawPastCpaCents,
    pastWeight,
    priceCentsUsed,
    avgRoasUsed,
    industryCategory,
  };
}

/**
 * Overlay cascade-resolved benchmarks (camelCase) on top of legacy pooled
 * benchmarks (snake_case). Resolved fields take precedence; legacy fills the
 * gaps. Translates resolved → legacy field names so the downstream callers
 * keep using a single shape (cpa_cents, cpc_cents, cpl_cents, avg_roas, ...).
 *
 * Tags the result with `_fromCascade: true` when any resolved field was
 * actually populated, so callers can attribute the source honestly.
 */
function overlayBench(resolved, legacy) {
  const base = legacy || {};
  if (!resolved) return base;

  const overlay = { ...base };
  if (resolved.cppCents != null) overlay.cpa_cents = resolved.cppCents;
  else if (resolved.cpaCents != null) overlay.cpa_cents = resolved.cpaCents;
  if (resolved.cplCents != null) overlay.cpl_cents = resolved.cplCents;
  if (resolved.cpcCents != null) overlay.cpc_cents = resolved.cpcCents;
  if (resolved.cpmCents != null) overlay.cpm_low_cents = resolved.cpmCents;
  if (resolved.cpmCents != null) overlay.cpm_high_cents = resolved.cpmCents;
  if (resolved.ctrPct != null) overlay.ctr_pct = resolved.ctrPct;
  if (resolved.cvrPct != null) overlay.conversion_rate_pct = resolved.cvrPct;
  if (resolved.roas != null) overlay.avg_roas = resolved.roas;

  const used =
    resolved.cpmCents != null ||
    resolved.ctrPct != null ||
    resolved.cvrPct != null ||
    resolved.cpaCents != null ||
    resolved.cpcCents != null ||
    resolved.cplCents != null ||
    resolved.cppCents != null ||
    resolved.roas != null;
  if (used) overlay._fromCascade = true;
  return overlay;
}
