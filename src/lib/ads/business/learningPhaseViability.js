/**
 * Learning phase viability check — run at plan creation to estimate whether
 * the proposed budget can exit Meta's learning phase (50 events / 7 days).
 *
 * Informational only — never blocks plan creation.
 * Source: Meta Help 112167992830700 (learning phase), 203183363050448 (budgets)
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { projectCpaFromFunnel } from "./mathHelpers";

const LEARNING_PHASE_EVENTS = 50;

/** Map Meta objective to plain-English event name */
function eventNameForObjective(metaObjective) {
  if (metaObjective === "OUTCOME_SALES") return "sale";
  if (metaObjective === "OUTCOME_LEADS") return "lead";
  if (metaObjective === "OUTCOME_TRAFFIC") return "click";
  return "conversion";
}

/** Micro budget threshold: below this, Traffic is acceptable for service businesses. */
const MICRO_BUDGET_DAILY_CENTS = 1000; // $10/day

/**
 * Recommend the best alternative objective for this business context.
 * Business-model-aware: product/mixed never get Traffic recommended.
 * Returns the single best option with a tailored explanation, or null.
 */
function recommendObjectiveAlternative({ metaObjective, businessModel, industryCategory, effectiveCpaCents, dailyBudgetCents }) {
  if (metaObjective === "OUTCOME_TRAFFIC" || metaObjective === "OUTCOME_AWARENESS" || metaObjective === "OUTCOME_ENGAGEMENT") {
    return null; // already a cheap objective
  }

  const benchmarks = lookupIndustryBenchmarks(industryCategory);
  const industryCpc = benchmarks?.cpc_cents || 80;

  // Product/eComm: NEVER recommend Traffic — clickers ≠ buyers
  if (businessModel === "product" || businessModel === "mixed") {
    if (metaObjective === "OUTCOME_LEADS") {
      return {
        objective: "OUTCOME_SALES",
        label: "Switch to Sales",
        reason: `Sales finds buyers, not form-fillers. Slower to learn, but finds the right audience.`,
      };
    }
    // OUTCOME_SALES: return null — stay with Sales, accept Learning Limited
    return null;
  }

  // Service: Leads is natural, Traffic only at micro budgets
  if (businessModel === "service") {
    if (metaObjective === "OUTCOME_SALES") {
      return {
        objective: "OUTCOME_LEADS",
        label: "Switch to Leads",
        reason: `Service businesses convert through consultations, not checkout. Form fills cost less, so Meta hits 50 data points faster.`,
      };
    }
    if (metaObjective === "OUTCOME_LEADS") {
      // Only suggest Traffic at micro budgets (<$10/day)
      if (dailyBudgetCents && dailyBudgetCents < MICRO_BUDGET_DAILY_CENTS) {
        return {
          objective: "OUTCOME_TRAFFIC",
          label: "Switch to Traffic",
          reason: `At this budget, clicks give Meta enough data to start learning. Move back to Leads when you can spend more.`,
        };
      }
      return null;
    }
  }

  // SaaS: Leads makes sense (free trial / demo signup)
  if (businessModel === "saas") {
    if (metaObjective === "OUTCOME_SALES") {
      return {
        objective: "OUTCOME_LEADS",
        label: "Switch to Leads",
        reason: `Software buyers sign up for a trial first. Optimizing for signups costs less and gives Meta data faster.`,
      };
    }
  }

  // Generic fallback: suggest Traffic (unknown business model)
  if (metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS") {
    const eventName = metaObjective === "OUTCOME_SALES" ? "purchase" : "lead";
    return {
      objective: "OUTCOME_TRAFFIC",
      label: "Switch to Traffic",
      reason: `A click costs around $${(industryCpc / 100).toFixed(2)} vs $${(effectiveCpaCents / 100).toFixed(0)} per ${eventName}. More data per dollar to learn from.`,
    };
  }

  return null;
}

/**
 * @param {Object} params
 * @param {number} params.dailyBudgetCents
 * @param {number|null} params.targetCpaCents - Break-even CPA (price × margin), used as a soft fallback only
 * @param {number} params.adSetCount
 * @param {string} params.metaObjective
 * @param {string|null} params.industryCategory
 * @param {Object|null} [params.brandKit]
 * @param {Object|null} [params.resolvedBenchmarks] - Cascade-resolved + past-blended { cpmCents, ctrPct, cvrPct }. When provided AND objective is Sales, funnel-derived CPA wins over break-even/industry fallbacks. This is the honest projection — Meta charges by CPM and conversion rates, not by the user's product price or margin.
 * @param {string|null} [params.businessModelOverride] - User-acknowledged business model (set when intake detected an industry vs product_type conflict and the user said it was intentional). When provided, it overrides inferBusinessModel(brandKit) inside objective-recommendation logic so a SaaS-industry brand selling a physical product doesn't get recommended Leads.
 * @returns {{ learningPhaseRisk: "high"|"healthy", projectedWeeklyConversions: number, budgetPerAdSetCents: number, effectiveCpaCents: number, cpaSource: "funnel_projection"|"margin"|"industry_benchmark", warning: string|null, remedies: string[]|null, advancedDetail: string|null, recommendedBudgetCents: number|null, recommendedObjective: object|null }}
 */
export function learningPhaseViabilityCheck({
  dailyBudgetCents,
  targetCpaCents,
  adSetCount,
  metaObjective,
  industryCategory,
  brandKit,
  resolvedBenchmarks = null,
  businessModelOverride = null,
}) {
  // CPM-based objectives have no conversion event — viability doesn't apply
  if (metaObjective === "OUTCOME_AWARENESS" || metaObjective === "OUTCOME_ENGAGEMENT") {
    return {
      learningPhaseRisk: "healthy",
      projectedWeeklyConversions: null,
      budgetPerAdSetCents: Math.round(dailyBudgetCents / Math.max(adSetCount, 1)),
      effectiveCpaCents: null,
      cpaSource: null,
      warning: null,
      remedies: null,
      recommendedBudgetCents: null,
      recommendedObjective: null,
    };
  }

  // Resolve effective cost-per-event based on objective type
  const benchmarks = lookupIndustryBenchmarks(industryCategory);
  let effectiveCpaCents;
  let cpaSource;

  if (metaObjective === "OUTCOME_TRAFFIC") {
    // Traffic optimizes for clicks — use CPC, never margin-based CPA
    effectiveCpaCents = benchmarks?.cpc_cents || 80; // fallback: cross-industry ~$0.80
    cpaSource = "industry_benchmark";
  } else if (metaObjective === "OUTCOME_LEADS") {
    // Leads optimizes for form fills / messages — use CPL
    effectiveCpaCents = benchmarks?.cpl_cents || 1200; // fallback: cross-industry ~$12
    cpaSource = "industry_benchmark";
  } else {
    // Sales — funnel projection is the honest cost. Break-even (margin) only
    // tells you what you can AFFORD per sale; it doesn't predict what Meta
    // will CHARGE per sale. The previous implementation used break-even as if
    // it were projected, producing optimistic learning-phase verdicts that
    // contradicted the plan's profitability check.
    //
    // Two-tier funnel input lookup so the intake (which calls without
    // resolvedBenchmarks) and the plan (which passes them explicitly) both
    // get funnel-derived CPA:
    //   1. resolvedBenchmarks passed in → cascade-resolved + past-blended (best)
    //   2. industryCategory only → derive from industry-pooled benchmarks
    let funnelInputs = resolvedBenchmarks;
    if (!funnelInputs && benchmarks) {
      const cpmCents = benchmarks.cpm_low_cents != null && benchmarks.cpm_high_cents != null
        ? Math.round((benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2)
        : null;
      funnelInputs = {
        cpmCents,
        ctrPct: benchmarks.ctr_pct ?? null,
        cvrPct: benchmarks.conversion_rate_pct ?? null,
      };
    }
    const funnelCpa = projectCpaFromFunnel(funnelInputs || {});
    if (funnelCpa && funnelCpa > 0) {
      effectiveCpaCents = funnelCpa;
      cpaSource = "funnel_projection";
    } else if (targetCpaCents && targetCpaCents > 0) {
      // Fallback only when funnel inputs are missing (e.g. caller didn't pass
      // resolvedBenchmarks). Soft estimate; flag the source so downstream UI
      // can attribute honestly.
      effectiveCpaCents = targetCpaCents;
      cpaSource = "margin";
    } else {
      effectiveCpaCents = benchmarks?.cpa_cents || 3800; // last-resort: cross-industry ~$38
      cpaSource = "industry_benchmark";
    }
  }

  const safeAdSetCount = Math.max(adSetCount, 1);
  const budgetPerAdSetCents = Math.round(dailyBudgetCents / safeAdSetCount);
  const weeklyBudgetPerAdSetCents = budgetPerAdSetCents * 7;
  const projectedWeeklyConversions = Math.round((weeklyBudgetPerAdSetCents / effectiveCpaCents) * 10) / 10;

  // Recommended daily budget = enough for 50 events/week (Meta's learning-phase threshold)
  const recommendedDailyCents = Math.ceil((LEARNING_PHASE_EVENTS * effectiveCpaCents) / 7) * safeAdSetCount;
  const recommendedDaily = Math.ceil(recommendedDailyCents / 100);

  // Intelligent objective recommendation — business-model-aware. Trust the
  // user-acknowledged override over industry inference: if the intake detected
  // a SaaS brand selling a physical product and the user said "that's
  // intentional," we should treat this campaign as a product campaign for the
  // purposes of recommendations (don't auto-suggest Leads).
  const businessModel = businessModelOverride
    || inferBusinessModel(brandKit || { industry: industryCategory });
  const recommendedObjective = recommendObjectiveAlternative({
    metaObjective, businessModel, industryCategory, effectiveCpaCents, dailyBudgetCents,
  });

  if (projectedWeeklyConversions >= LEARNING_PHASE_EVENTS) {
    return {
      learningPhaseRisk: "healthy",
      projectedWeeklyConversions,
      budgetPerAdSetCents,
      effectiveCpaCents,
      cpaSource,
      warning: null,
      remedies: null,
      recommendedBudgetCents: null,
      recommendedObjective: null,
    };
  }

  const eventName = eventNameForObjective(metaObjective);
  const eventNamePlural = eventName + "s";
  const dailyDollars = Math.round(dailyBudgetCents / 100);
  const cpaDollars = Math.round(effectiveCpaCents / 100);
  const cpaLabel = cpaSource === "industry_benchmark"
    ? `average cost per ${eventName} in ${industryCategory || "your industry"}`
    : `your break-even cost per ${eventName} (CPA)`;

  const summary = `Since you picked ${metaObjective === "OUTCOME_SALES" ? "Sales" : metaObjective === "OUTCOME_LEADS" ? "Leads" : "Traffic"}, `
    + `Meta needs at least 50 ${eventNamePlural} in the first week to figure out who your best customers are. `
    + `At $${dailyDollars}/day, you'd get about ${projectedWeeklyConversions}. That's not enough for Meta to work with, `
    + `so your ads will cost more and won't perform as well.`;

  const isProductBusiness = businessModel === "product" || businessModel === "mixed";
  const remedies = [
    // For product/mixed with no alternative: recommend staying the course
    (!recommendedObjective && isProductBusiness) ? {
      type: "stay_course",
      label: `Stay with ${metaObjective === "OUTCOME_SALES" ? "Sales" : "Leads"}`,
      detail: `Learning Limited is normal at this budget. Meta still learns who buys — more valuable than finding clickers.`,
    } : null,
    recommendedObjective ? {
      type: "objective",
      label: recommendedObjective.label,
      detail: recommendedObjective.reason,
    } : null,
    safeAdSetCount > 1 ? {
      type: "adsets",
      label: "Combine ad sets into one",
      detail: `Your $${dailyDollars}/day is split across ${safeAdSetCount}. One ad set doubles the data Meta gets.`,
    } : null,
    {
      type: "increase_budget",
      label: `Raise daily to $${recommendedDaily}`,
      detail: `hits 50 ${eventNamePlural}/week so Meta exits learning.`,
    },
  ].filter(Boolean);

  return {
    learningPhaseRisk: "high",
    projectedWeeklyConversions,
    budgetPerAdSetCents,
    effectiveCpaCents,
    cpaSource,
    warning: summary,
    remedies,
    advancedDetail:
      `The ${cpaLabel} is $${cpaDollars}. `
      + `At $${dailyDollars}/day ($${dailyDollars * 7}/week), that's about ${projectedWeeklyConversions} ${eventNamePlural} per week. `
      + `Meta needs 50 within 7 days to exit its learning phase. `
      + `To hit that, you'd need about $${recommendedDaily}/day.`,
    recommendedBudgetCents: recommendedDailyCents,
    recommendedObjective,
  };
}
