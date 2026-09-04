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
import { formatMoney } from "@/lib/utils/money";

/**
 * Meta's learning-phase bar: ~50 optimization events per ad set per 7 days.
 * Exported because the strategist prompt now shows the user's projected weekly
 * volume against it, and that number must be the same one this check uses.
 *
 * Source: Meta Help 112167992830700 (learning phase) | confidence: HIGH
 */
export const LEARNING_PHASE_EVENTS = 50;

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
function recommendObjectiveAlternative({ metaObjective, businessModel, industryCategory, effectiveCpaCents, dailyBudgetCents, currency = "USD" }) {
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

  // Signup-led businesses (SaaS today). The old rule here was "software buyers
  // sign up for a trial first," stated as a fact about the category. It isn't
  // one: a SaaS that charges on the landing path IS running a sale, and a
  // paid subscription start is a purchase Meta can optimize on directly.
  //
  // What actually decides it is signal density. Meta needs ~50 conversions per
  // ad set per week to exit learning. If the revenue event clears that bar at
  // this budget, stay on Sales and optimize on the thing that makes money. If
  // it doesn't, the cheaper upstream signup event is the only way to give Meta
  // enough to learn from — and that's a BUDGET argument, not a SaaS one, which
  // is why it's computed rather than assumed.
  if (businessModel === "saas") {
    if (metaObjective === "OUTCOME_SALES") {
      const weeklyAtThisBudget = effectiveCpaCents > 0
        ? (dailyBudgetCents * 7) / effectiveCpaCents
        : 0;
      if (weeklyAtThisBudget >= LEARNING_PHASE_EVENTS) return null; // Sales clears the bar — leave it alone.
      return {
        objective: "OUTCOME_LEADS",
        label: "Switch to Leads",
        reason: `At this budget you'd get about ${Math.floor(weeklyAtThisBudget)} sales a week, and Meta needs ${LEARNING_PHASE_EVENTS} to learn. Optimizing for signups costs less per event, so it hits that bar.`,
      };
    }
  }

  // Generic fallback: suggest Traffic (unknown business model)
  if (metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS") {
    const eventName = metaObjective === "OUTCOME_SALES" ? "purchase" : "lead";
    return {
      objective: "OUTCOME_TRAFFIC",
      label: "Switch to Traffic",
      reason: `A click costs around ${formatMoney(industryCpc, currency, { precision: "exact" })} vs ${formatMoney(effectiveCpaCents, currency, { precision: "whole" })} per ${eventName}. More data per dollar to learn from.`,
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
 * @param {number|null} [params.forcedEffectiveCpaCents] - Caller-provided CPA in cents. When set, bypasses all internal CPA resolution (funnel/break-even/industry) and uses this value as effectiveCpaCents with cpaSource="caller_provided". Use this when the caller has already run the product-specific funnel estimator and wants viability + recommendedBudgetCents to use the SAME number — otherwise viability falls back to industry-pooled benchmarks and produces a contradictory floor (the "$256 vs $2,721" bug).
 * @returns {{ learningPhaseRisk: "high"|"healthy", deliveryOutcome: "healthy"|"learning_limited_growth"|"learning_limited_indefinite"|null, projectedWeeklyConversions: number, budgetPerAdSetCents: number, effectiveCpaCents: number, cpaSource: "funnel_projection"|"margin"|"industry_benchmark"|"caller_provided", warning: string|null, remedies: string[]|null, advancedDetail: string|null, recommendedBudgetCents: number|null, recommendedObjective: object|null }}
 *
 * deliveryOutcome — structured label the LLM must honor (paired voice rule in
 * shared/voice.js). Replaces ad-hoc prose framing like "Meta still learns who
 * buys" / "expect 3-4 weeks to accumulate meaningful data" which implied a
 * finite timeline Meta does not actually provide. Values:
 *   - "healthy": projected_weekly_conversions ≥ 50 → exits learning normally.
 *   - "learning_limited_growth": 60-99% of threshold → close, plausibly exits
 *     with modest budget/audience tuning. Not stuck, just slow.
 *   - "learning_limited_indefinite": < 60% of threshold → will NOT exit at
 *     this configuration. Meta does not lower the bar over time. The honest
 *     framing is "degraded delivery for the entire run; you accumulate pixel
 *     signal but the current campaign's performance does not stabilize."
 *   - null: CPM-only objectives (awareness/engagement) — no conversion event.
 */
export function learningPhaseViabilityCheck({
  dailyBudgetCents,
  // Account currency for the prose below; defaults to the historical dollars.
  currency = "USD",
  targetCpaCents,
  adSetCount,
  metaObjective,
  industryCategory,
  brandKit,
  resolvedBenchmarks = null,
  businessModelOverride = null,
  forcedEffectiveCpaCents = null,
}) {
  // CPM-based objectives have no conversion event — viability doesn't apply
  if (metaObjective === "OUTCOME_AWARENESS" || metaObjective === "OUTCOME_ENGAGEMENT") {
    return {
      learningPhaseRisk: "healthy",
      deliveryOutcome: null,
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

  // Caller-provided CPA wins over everything. Used by consult_budget_assessment
  // when the funnel estimator has already produced a product-specific CPA — we
  // want viability + funnelProjection to surface the SAME learning floor, not
  // two contradictory ones derived from different CPA assumptions.
  if (forcedEffectiveCpaCents && forcedEffectiveCpaCents > 0) {
    effectiveCpaCents = forcedEffectiveCpaCents;
    cpaSource = "caller_provided";
  } else if (metaObjective === "OUTCOME_TRAFFIC") {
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
      deliveryOutcome: "healthy",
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

  // Sub-threshold: bucket into "close enough to exit with tuning" vs
  // "structurally won't exit at this config." 60% threshold chosen so a
  // campaign at 30/50 events is "growth" (one budget bump exits), and < 30
  // is "indefinite" (needs structural change — bigger budget, different
  // event, broader audience). The honest framing in voice.js depends on
  // this label; misclassifying here cascades into bad LLM prose.
  const conversionRatio = projectedWeeklyConversions / LEARNING_PHASE_EVENTS;
  const deliveryOutcome =
    conversionRatio >= 0.6
      ? "learning_limited_growth"
      : "learning_limited_indefinite";

  const eventName = eventNameForObjective(metaObjective);
  const eventNamePlural = eventName + "s";
  const dailyDollars = Math.round(dailyBudgetCents / 100);
  const cpaDollars = Math.round(effectiveCpaCents / 100);
  const cpaLabel = cpaSource === "industry_benchmark"
    ? `average cost per ${eventName} in ${industryCategory || "your industry"}`
    : `your break-even cost per ${eventName} (CPA)`;

  // 50 events/week is Meta's learning-phase curve — where its algorithm
  // stabilizes — NOT a hard cutoff. Below it, delivery is learning-limited
  // (pricier, less steady), not broken. Keep it short and plain.
  const summary =
    `At ${formatMoney(dailyBudgetCents, currency, { precision: "whole" })}/day you'd get about ${projectedWeeklyConversions} ${eventNamePlural} a week. `
    + `Meta finishes learning around 50 a week, so below that your ads cost more and results are less steady until budget goes up.`;

  const isProductBusiness = businessModel === "product" || businessModel === "mixed";
  // "Stay course" detail is now outcome-aware. The prior text ("Meta still
  // learns who buys") implied progress over time, which is false when
  // delivery_outcome is "learning_limited_indefinite" — Meta does not lower
  // the bar. Authoritative framing lives in voice.js's delivery_outcome rule;
  // the strings here are secondary scaffolding the LLM may quote, so they
  // must not contradict the rule.
  // Best-practice framing: fund to the floor so the campaign exits learning.
  // Running below it is a fallback the user can CHOOSE when budget is capped —
  // pixel signal is the one consolation, NOT a reason to spend less on purpose.
  const stayCourseDetail =
    deliveryOutcome === "learning_limited_indefinite"
      ? `Below the learning floor you'll stay in Learning Limited for the full run — not slow learning, signal-starved. Expect elevated CPAs, volatile delivery, and rising frequency. Best practice is to fund to the floor so the campaign actually exits learning. If your budget is genuinely capped here, the one consolation is the purchase pixel signal you can reuse in future lookalike/retargeting campaigns — a fallback, not a reason to choose this on purpose.`
      : `Close to the learning floor — a modest budget or audience adjustment can push the ad set out of Learning Limited. Optimizing for the right buyer signal is more valuable than fast-learning on clicks here.`;
  const remedies = [
    // Best practice leads: fund to the floor so the campaign exits learning.
    {
      type: "increase_budget",
      label: `Raise daily to ${formatMoney(recommendedDaily * 100, currency, { precision: "whole" })}`,
      detail: `hits 50 ${eventNamePlural}/week so Meta exits learning.`,
    },
    recommendedObjective ? {
      type: "objective",
      label: recommendedObjective.label,
      detail: recommendedObjective.reason,
    } : null,
    safeAdSetCount > 1 ? {
      type: "adsets",
      label: "Combine ad sets into one",
      detail: `Your ${formatMoney(dailyBudgetCents, currency, { precision: "whole" })}/day is split across ${safeAdSetCount}. One ad set doubles the data Meta gets.`,
    } : null,
    // Last: the user-choosable fallback when budget is genuinely capped. Framed
    // as a tradeoff to accept, never as Blot's recommended path.
    (!recommendedObjective && isProductBusiness) ? {
      type: "stay_course",
      label: `Stay with ${metaObjective === "OUTCOME_SALES" ? "Sales" : "Leads"}`,
      detail: stayCourseDetail,
    } : null,
  ].filter(Boolean);

  return {
    learningPhaseRisk: "high",
    deliveryOutcome,
    projectedWeeklyConversions,
    budgetPerAdSetCents,
    effectiveCpaCents,
    cpaSource,
    warning: summary,
    remedies,
    advancedDetail:
      `The ${cpaLabel} is ${formatMoney(effectiveCpaCents, currency, { precision: "whole" })}. `
      + `At ${formatMoney(dailyBudgetCents, currency, { precision: "whole" })}/day (${formatMoney(dailyBudgetCents * 7, currency, { precision: "whole" })}/week), that's about ${projectedWeeklyConversions} ${eventNamePlural} per week. `
      + `Meta needs 50 within 7 days to exit its learning phase. `
      + `To hit that, you'd need about ${formatMoney(recommendedDaily * 100, currency, { precision: "whole" })}/day.`,
    recommendedBudgetCents: recommendedDailyCents,
    recommendedObjective,
  };
}
