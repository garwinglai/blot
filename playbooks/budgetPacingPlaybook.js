/**
 * Phased budget pacing: Phase 1 (learning) + remaining runway.
 * Phase 1 targets 50 events/week at seasonally adjusted CPA.
 *
 * REVIEW CADENCE: Quarterly. Next review: 2026-07-06.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";

const LEARNING_EVENTS = 50;

function resolveBaseCPA(objectiveKey, priceCents, benchmarks) {
  if (objectiveKey === "OUTCOME_SALES") {
    return (priceCents && benchmarks?.avg_roas)
      ? Math.max(500, Math.round(priceCents / benchmarks.avg_roas))
      : (benchmarks?.cpa_cents || 3800);
  }
  if (objectiveKey === "OUTCOME_TRAFFIC") return benchmarks?.cpc_cents || 80;
  if (objectiveKey === "OUTCOME_LEADS") return benchmarks?.cpl_cents || 2800;
  return 3800;
}

/**
 * @param {Object} p
 * @param {number} p.totalBudgetCents
 * @param {string} [p.objectiveKey]
 * @param {number|null} [p.marginPercent]
 * @param {number|null} [p.priceCents]
 * @param {string|null} [p.industryCategory]
 * @param {Object|null} [p.pixelCPA] — reserved for Phase 5
 */
export function computePhasedPlan({
  totalBudgetCents,
  objectiveKey = "OUTCOME_SALES",
  marginPercent = null,
  priceCents = null,
  industryCategory = null,
  pixelCPA = null,
}) {
  const benchmarks = lookupIndustryBenchmarks(industryCategory);
  const baseCPA = resolveBaseCPA(objectiveKey, priceCents, benchmarks);
  const seasonalMultiplier = getSeasonalMultiplier(industryCategory);
  const adjustedCPA = Math.round(baseCPA * seasonalMultiplier);

  const learningRateDaily = Math.ceil((LEARNING_EVENTS * adjustedCPA) / 7);
  const phase1Cost = learningRateDaily * 7;
  const remaining = totalBudgetCents - phase1Cost;

  const fmt = (c) => `$${Math.round(c / 100)}`;
  let scenario, phase1, remainingPhase;

  if (totalBudgetCents < phase1Cost) {
    scenario = "cant_cover_phase1";
    phase1 = { dailyCents: Math.ceil(totalBudgetCents / 7), durationDays: 7, totalCents: totalBudgetCents,
      reason: "Your budget won't cover full learning. We'll spend it over 7 days to get as much data as possible." };
    remainingPhase = null;
  } else if (remaining < learningRateDaily * 3) {
    scenario = "exact_phase1";
    phase1 = { dailyCents: learningRateDaily, durationDays: 7, totalCents: phase1Cost,
      reason: "After 7 days, Blot evaluates and recommends next steps." };
    remainingPhase = null;
  } else if (totalBudgetCents <= phase1Cost * 3) {
    scenario = "phase1_plus_runway";
    const sustainDays = Math.max(1, Math.floor(remaining / learningRateDaily));
    phase1 = { dailyCents: learningRateDaily, durationDays: 7, totalCents: phase1Cost,
      reason: "Phase 1 learns, then we sustain with remaining budget." };
    remainingPhase = { totalCents: remaining, dailyCents: Math.ceil(remaining / sustainDays), durationDays: sustainDays,
      reason: "Sustain phase -- keep spending at a steady rate." };
  } else {
    scenario = "large_budget";
    phase1 = { dailyCents: learningRateDaily, durationDays: 7, totalCents: phase1Cost,
      reason: `We only need ${fmt(phase1Cost)} to learn. Let's see results before deploying the remaining ${fmt(remaining)}.` };
    remainingPhase = { totalCents: remaining, dailyCents: learningRateDaily,
      durationDays: Math.floor(remaining / learningRateDaily),
      reason: "Reserved -- deploy after Phase 1 results." };
  }

  const eventName = objectiveKey === "OUTCOME_SALES" ? "sales" : objectiveKey === "OUTCOME_LEADS" ? "leads" : "clicks";
  return {
    phase1, remaining: remainingPhase, scenario,
    scalingRecommendation: { dailyCents: learningRateDaily, weeklySales: LEARNING_EVENTS,
      reason: `${fmt(learningRateDaily)}/day targets ~50 ${eventName}/week for full optimization` },
    blotRecommendedPhase1Daily: learningRateDaily,
  };
}
