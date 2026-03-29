/**
 * Learning phase viability check — run at plan creation to estimate whether
 * the proposed budget can exit Meta's learning phase (50 events / 7 days).
 *
 * Informational only — never blocks plan creation.
 * Source: Meta Help 112167992830700 (learning phase), 203183363050448 (budgets)
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

const LEARNING_PHASE_EVENTS = 50;
const HEALTHY_BUFFER = 70; // >= 70 projected = healthy margin

/**
 * Recommend the best alternative objective for this business context.
 * Returns the single best option with a tailored explanation, or null.
 */
function recommendObjectiveAlternative({ metaObjective, businessModel, industryCategory, effectiveCpaCents }) {
  if (metaObjective === "OUTCOME_TRAFFIC" || metaObjective === "OUTCOME_AWARENESS" || metaObjective === "OUTCOME_ENGAGEMENT") {
    return null; // already a cheap objective
  }

  const benchmarks = lookupIndustryBenchmarks(industryCategory);
  const industryCpc = benchmarks?.cpc_cents || 80;
  const trafficEventsPerWeek = effectiveCpaCents > 0
    ? Math.round((HEALTHY_BUFFER * effectiveCpaCents) / industryCpc)
    : null;

  // Services → Leads is natural, but at low budget Traffic builds the pipeline cheaper
  if (businessModel === "service") {
    if (metaObjective === "OUTCOME_SALES") {
      return {
        objective: "OUTCOME_LEADS",
        label: "Leads",
        reason: `Service businesses convert through consultations, not checkout carts. `
          + `Lead campaigns optimize for form fills or messages, which cost a fraction of a sale event. `
          + `At your budget, this gets Meta the 50+ weekly events it needs to learn fast.`,
      };
    }
    if (metaObjective === "OUTCOME_LEADS") {
      return {
        objective: "OUTCOME_TRAFFIC",
        label: "Traffic",
        reason: `Lead events are expensive in ${industryCategory || "your industry"} `
          + `(~$${(effectiveCpaCents / 100).toFixed(0)} each). A Traffic campaign drives visitors to your `
          + `booking page for ~$${(industryCpc / 100).toFixed(2)} per click — ${trafficEventsPerWeek ? `roughly ${trafficEventsPerWeek} clicks/week` : "many more events"} `
          + `at this budget. Once Meta learns who clicks, you can retarget them with a Lead campaign.`,
      };
    }
  }

  // Product/e-commerce → optimize for cheaper conversion event
  if (businessModel === "product" || businessModel === "mixed") {
    if (metaObjective === "OUTCOME_SALES") {
      return {
        objective: "OUTCOME_TRAFFIC",
        label: "Traffic",
        reason: `Purchase events in ${industryCategory || "your industry"} average `
          + `~$${(effectiveCpaCents / 100).toFixed(0)} each — too expensive for Meta to collect 50 events/week at your budget. `
          + `A Traffic campaign sends shoppers to your product page for ~$${(industryCpc / 100).toFixed(2)} per click. `
          + `This builds your pixel data fast, then you switch to Sales once Meta knows your audience.`,
      };
    }
    if (metaObjective === "OUTCOME_LEADS") {
      return {
        objective: "OUTCOME_TRAFFIC",
        label: "Traffic",
        reason: `Product businesses convert on the product page, not lead forms. `
          + `A Traffic campaign sends shoppers directly to your store at ~$${(industryCpc / 100).toFixed(2)} per click — `
          + `building purchase intent and pixel data faster than a Lead campaign.`,
      };
    }
  }

  // SaaS → Leads makes sense (free trial / demo signup)
  if (businessModel === "saas") {
    if (metaObjective === "OUTCOME_SALES") {
      return {
        objective: "OUTCOME_LEADS",
        label: "Leads",
        reason: `SaaS purchases rarely happen on first click — people sign up for trials or demos first. `
          + `A Lead campaign optimizes for signups, which cost much less than a purchase event. `
          + `This gives Meta the conversion volume it needs to learn your audience quickly.`,
      };
    }
  }

  // Generic fallback
  if (metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS") {
    return {
      objective: "OUTCOME_TRAFFIC",
      label: "Traffic",
      reason: `Link clicks cost ~$${(industryCpc / 100).toFixed(2)} vs ~$${(effectiveCpaCents / 100).toFixed(0)} per ${metaObjective === "OUTCOME_SALES" ? "purchase" : "lead"}. `
        + `A Traffic campaign gives Meta enough weekly events to learn your audience fast. `
        + `Once the pixel has data, you can switch to ${metaObjective === "OUTCOME_SALES" ? "Sales" : "Leads"} with better results.`,
    };
  }

  return null;
}

/**
 * @param {{ dailyBudgetCents: number, targetCpaCents: number|null, adSetCount: number, metaObjective: string, industryCategory: string|null, brandKit?: object|null }} params
 * @returns {{ learningPhaseRisk: "high"|"moderate"|"healthy", projectedWeeklyConversions: number, budgetPerAdSetCents: number, effectiveCpaCents: number, cpaSource: "margin"|"industry_benchmark", warning: string|null, remedies: string[]|null, advancedDetail: string|null, recommendedBudgetCents: number|null, recommendedObjective: object|null }}
 */
export function learningPhaseViabilityCheck({
  dailyBudgetCents,
  targetCpaCents,
  adSetCount,
  metaObjective,
  industryCategory,
  brandKit,
}) {
  // Resolve effective CPA: margin-based or industry fallback
  let effectiveCpaCents = targetCpaCents;
  let cpaSource = "margin";

  if (!effectiveCpaCents || effectiveCpaCents <= 0) {
    const benchmarks = lookupIndustryBenchmarks(industryCategory);
    effectiveCpaCents = benchmarks?.cpa_cents || 3800; // fallback: cross-industry ~$38
    cpaSource = "industry_benchmark";
  }

  const safeAdSetCount = Math.max(adSetCount, 1);
  const budgetPerAdSetCents = Math.round(dailyBudgetCents / safeAdSetCount);
  const weeklyBudgetPerAdSetCents = budgetPerAdSetCents * 7;
  const projectedWeeklyConversions = Math.round((weeklyBudgetPerAdSetCents / effectiveCpaCents) * 10) / 10;

  // Recommended daily budget = enough for HEALTHY_BUFFER (70 events/week) with comfortable margin
  const recommendedDailyCents = Math.ceil((HEALTHY_BUFFER * effectiveCpaCents) / 7) * safeAdSetCount;
  const recommendedDaily = Math.ceil(recommendedDailyCents / 100);

  // Intelligent objective recommendation
  const businessModel = inferBusinessModel(brandKit || { industry: industryCategory });
  const recommendedObjective = recommendObjectiveAlternative({
    metaObjective, businessModel, industryCategory, effectiveCpaCents,
  });

  if (projectedWeeklyConversions >= HEALTHY_BUFFER) {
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

  const budgetPerDay = (budgetPerAdSetCents / 100).toFixed(0);
  const weeksToLearn = projectedWeeklyConversions > 0
    ? Math.ceil(LEARNING_PHASE_EVENTS / projectedWeeklyConversions)
    : null;

  const budgetReasonParts = [
    `Raise your daily budget to $${recommendedDaily}/day`,
    ` — this gives Meta ~70 conversion events per week,`,
    ` comfortably above the 50-event minimum.`,
    cpaSource === "industry_benchmark"
      ? ` (Based on the average $${(effectiveCpaCents / 100).toFixed(0)} cost per result in ${industryCategory || "your industry"}.)`
      : ` (Based on your $${(effectiveCpaCents / 100).toFixed(0)} break-even CPA.)`,
  ];
  const budgetRemedy = budgetReasonParts.join("");

  if (projectedWeeklyConversions < LEARNING_PHASE_EVENTS) {
    const summary = "Your budget is too low for Meta to learn who your best customers are. "
      + "Until it figures that out, your ads will cost more and won't perform as well.";

    const continueAsIsProjection = weeksToLearn
      ? `At this budget, it could take around ${weeksToLearn} week${weeksToLearn > 1 ? "s" : ""} instead of the usual 1 to 2 weeks. You'll likely pay 20 to 40% more per result until then.`
      : "At this budget, your campaign may never finish learning, which means higher costs indefinitely.";

    return {
      learningPhaseRisk: "high",
      projectedWeeklyConversions,
      budgetPerAdSetCents,
      effectiveCpaCents,
      cpaSource,
      warning: summary,
      remedies: [
        safeAdSetCount > 1 ? "Combine your ad sets into fewer groups so each one gets more budget" : null,
        budgetRemedy,
        metaObjective === "OUTCOME_SALES"
          ? "Start by optimizing for Add to Cart instead of Purchase (it's cheaper and helps Meta learn faster)"
          : null,
        recommendedObjective ? recommendedObjective.reason : null,
      ].filter(Boolean),
      advancedDetail:
        `At $${budgetPerDay}/day per ad set, you're projected to get about ${projectedWeeklyConversions} conversions per week. `
        + `Meta requires 50 conversion events within 7 days to exit the learning phase. `
        + `Below that threshold, the campaign enters "Learning Limited" status, `
        + `which means higher CPAs and less efficient delivery.`,
      recommendedBudgetCents: recommendedDailyCents,
      recommendedObjective,
      continueAsIsProjection,
    };
  }

  // moderate: 50-69
  return {
    learningPhaseRisk: "moderate",
    projectedWeeklyConversions,
    budgetPerAdSetCents,
    effectiveCpaCents,
    cpaSource,
    warning:
      "Your budget should work, but there's not much room for off days. A slow week could set your campaign back.",
    remedies: [
      budgetRemedy,
      recommendedObjective ? recommendedObjective.reason : null,
    ].filter(Boolean),
    advancedDetail:
      `You're projected at about ${projectedWeeklyConversions} conversions per week, just above Meta's 50-event learning phase threshold. `
      + `Small fluctuations in performance could temporarily drop you back into "Learning Limited" status.`,
    recommendedBudgetCents: recommendedDailyCents,
    recommendedObjective,
    continueAsIsProjection:
      "Your campaign should finish learning, but a slow week could temporarily push it back into learning mode, meaning higher costs until it recovers.",
  };
}
