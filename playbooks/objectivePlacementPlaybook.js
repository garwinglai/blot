/**
 * Objective placement playbook — deterministic.
 * Meta needs ~50 optimization events per 7-day window to exit learning.
 * Budget determines which objective can realistically hit 50 events:
 * - Sales: 50 purchases (CPA $30–60+) → ~$250+/day
 * - Leads: 50 leads (CPL ~$10) → ~$73/day
 * - Traffic: 50 clicks (CPC ~$0.85) → ~$6/day
 *
 * Ladder: Sales → Leads → Traffic when budget can't support higher objective.
 * User can always insist; we surface the truth, never block.
 *
 * @see mathHelpers: calculateMinBudgetForLearning(targetCPA, 50)
 * @see Meta: https://www.facebook.com/business/help/112167992830700
 * @see Cropink, Jon Loomer, Benly (2025–2026)
 */

import {
  calculateBreakEvenCPA,
  calculateMinBudgetForLearning,
} from "@/lib/ads/business/mathHelpers";
import { BENCHMARKS, getEffectiveBenchmarks } from "./benchmarks";

export const PLAYBOOK_META = {
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-01-15" },
    { name: "Cropink", url: "https://cropink.com/minimum-budget-for-facebook-ads", accessed: "2026-01-15" },
    { name: "Birch (WordStream)", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks", accessed: "2025-12-15" },
  ],
  valuesToVerify: ["DEFAULT_CPC_CENTS", "DEFAULT_CPL_CENTS", "DEFAULT_PURCHASE_CPA_CENTS"],
};

/** Knowledge for Blot to surface when criteria don't align. Never block; educate. */
export const OBJECTIVE_BUDGET_KNOWLEDGE = {
  rule: "Meta needs ~50 optimization events in a 7-day window to exit learning and optimize effectively.",
  byObjective: {
    OUTCOME_SALES: {
      eventsNeeded: 50,
      eventType: "purchases",
      typicalCostPerEventCents: BENCHMARKS.DEFAULT_PURCHASE_CPA_CENTS,
      minDailyCentsForLearning: 25000,
      minTotal7DayCents: 175000,
    },
    OUTCOME_LEADS: {
      eventsNeeded: 50,
      eventType: "leads",
      typicalCostPerEventCents: BENCHMARKS.DEFAULT_CPL_CENTS,
      minDailyCentsForLearning: 7300,
      minTotal7DayCents: 51100,
    },
    OUTCOME_TRAFFIC: {
      eventsNeeded: 50,
      eventType: "clicks",
      typicalCostPerEventCents: BENCHMARKS.DEFAULT_CPC_CENTS,
      minDailyCentsForLearning: 610,
      minTotal7DayCents: 4250,
    },
  },
  ladder: "When budget can't support an objective, recommend the next one that can hit 50 events: Sales → Leads → Traffic.",
  insistMessage:
    "User can proceed with their choice. Surface: what we recommend, why, and that results may be affected (Learning Limited).",
};

/** @deprecated Import from benchmarks.js instead. Kept for backwards compatibility. */
export const DEFAULT_CPL_CENTS = BENCHMARKS.DEFAULT_CPL_CENTS;

/** @deprecated Import from benchmarks.js instead. Kept for backwards compatibility. */
export const DEFAULT_CPC_CENTS = BENCHMARKS.DEFAULT_CPC_CENTS;

/** User-facing goal keywords. */
const SALES_GOALS = ["sales", "sell", "conversions", "purchases", "revenue"];
const LEADS_GOALS = ["leads", "signups", "contacts", "bookings", "donations", "donate", "demos", "demo", "trials", "free trial"];
const ENGAGEMENT_GOALS = [
  "engagement", "video views", "reels", "likes", "shares", "comments",
  "messenger", "video view", "watch",
];

/**
 * Infer user's stated goal from text.
 * @param {string} text - User message
 * @returns {"sales" | "leads" | "traffic" | "awareness" | "engagement" | null}
 */
export function inferUserGoal(text) {
  if (!text || typeof text !== "string") return null;
  const lower = text.toLowerCase();
  if (SALES_GOALS.some((g) => lower.includes(g))) return "sales";
  if (LEADS_GOALS.some((g) => lower.includes(g))) return "leads";
  if (lower.includes("traffic") || lower.includes("clicks")) return "traffic";
  if (lower.includes("awareness") || lower.includes("reach")) return "awareness";
  if (ENGAGEMENT_GOALS.some((g) => lower.includes(g))) return "engagement";
  return null;
}

const META_OBJECTIVE_BY_GOAL = {
  leads: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  awareness: "OUTCOME_AWARENESS",
  engagement: "OUTCOME_ENGAGEMENT",
};

/**
 * Recommend Meta objective and reasoning.
 * Ladder: Sales → Leads → Traffic when budget can't support 50 events.
 *
 * @param {Object} params
 * @param {string} params.userGoal - "sales" | "leads" | "traffic" | "awareness" | "engagement"
 * @param {number} params.budgetCents - Daily budget in cents (effective daily for total)
 * @param {number} [params.aovCents] - AOV in cents (optional)
 * @param {number} [params.marginPct] - Gross margin 0–100 (optional)
 * @param {number} [params.cplCents] - Cost per lead override (default DEFAULT_CPL_CENTS)
 * @param {Object} [params.industryBenchmarks] - Industry-specific benchmarks
 * @returns {{ metaObjective: string, userFacingReason: string | null, recommendationReason: string | null, insistProceedMessage: string | null, shouldAskAovMargin: boolean }}
 */
export function recommendObjective({
  userGoal,
  budgetCents,
  aovCents,
  marginPct,
  cplCents,
  industryBenchmarks,
}) {
  const eff = getEffectiveBenchmarks(industryBenchmarks);
  const effectiveCplCents = cplCents || eff.DEFAULT_CPL_CENTS;
  const hasAovMargin = aovCents != null && aovCents > 0 && marginPct != null && marginPct > 0;
  const metaSales = "OUTCOME_SALES";
  const metaLeads = "OUTCOME_LEADS";
  const metaTraffic = "OUTCOME_TRAFFIC";

  const passThrough = META_OBJECTIVE_BY_GOAL[userGoal];
  if (passThrough && userGoal !== "leads") {
    return {
      metaObjective: passThrough,
      userFacingReason: null,
      recommendationReason: null,
      insistProceedMessage: null,
      shouldAskAovMargin: false,
    };
  }

  if (userGoal === "sales") {
    return recommendForSales({ budgetCents, hasAovMargin, aovCents, marginPct });
  }

  if (userGoal === "leads") {
    return recommendForLeads({ budgetCents, cplCents: effectiveCplCents });
  }

  return {
    metaObjective: metaLeads,
    userFacingReason: null,
    recommendationReason: null,
    insistProceedMessage: null,
    shouldAskAovMargin: false,
  };
}

function recommendForSales({ budgetCents, hasAovMargin, aovCents, marginPct }) {
  const metaLeads = "OUTCOME_LEADS";
  const metaSales = "OUTCOME_SALES";

  if (!hasAovMargin) {
    const reason =
      "Meta needs ~50 conversions per week to optimize. Without your AOV and margin, Leads builds signal faster—you can switch to Sales once you have data.";
    return {
      metaObjective: metaLeads,
      userFacingReason: `We'll work toward sales. ${reason}`,
      recommendationReason: reason,
      insistProceedMessage:
        "You asked for Sales. Without AOV/margin we can't verify budget adequacy. Leads typically needs ~$73/day for 50 events. Proceed with Sales if that fits your strategy; the algorithm may stay in Learning Limited.",
      shouldAskAovMargin: true,
    };
  }

  const breakEvenCPA = calculateBreakEvenCPA(aovCents, marginPct);
  const minDailyForLearning = calculateMinBudgetForLearning(breakEvenCPA, 50);

  if (budgetCents < minDailyForLearning) {
    const minDailyDollars = (minDailyForLearning / 100).toFixed(0);
    const cpaDollars = (breakEvenCPA / 100).toFixed(0);
    const budgetDollars = (budgetCents / 100).toFixed(0);
    const reason = `At $${budgetDollars}/day and break-even CPA $${cpaDollars}, Meta needs ~50 events/week—that typically requires ~$${minDailyDollars}/day for conversions. Leads builds signal faster; switch to Sales once you have results.`;
    return {
      metaObjective: metaLeads,
      userFacingReason: reason,
      recommendationReason: reason,
      insistProceedMessage: `You asked for Sales. ${reason} You can proceed with Sales; the campaign may show Learning Limited until you have enough conversions.`,
      shouldAskAovMargin: false,
    };
  }

  return {
    metaObjective: metaSales,
    userFacingReason: null,
    recommendationReason: null,
    insistProceedMessage: null,
    shouldAskAovMargin: false,
  };
}

function recommendForLeads({ budgetCents, cplCents }) {
  const metaLeads = "OUTCOME_LEADS";
  const metaTraffic = "OUTCOME_TRAFFIC";
  const minDailyFor50Leads = calculateMinBudgetForLearning(cplCents, 50);

  if (budgetCents < minDailyFor50Leads) {
    const budgetDollars = (budgetCents / 100).toFixed(0);
    const estLeadsPerWeek = Math.floor((budgetCents * 7) / cplCents);
    const minDailyDollars = (minDailyFor50Leads / 100).toFixed(0);
    const reason =
      `At $${budgetDollars}/day you'd get ~${estLeadsPerWeek} leads/week; Meta needs 50 to optimize. ` +
      `Traffic can exit learning at this budget (50 clicks ≈ $6/day). We recommend Traffic to build signal—switch to Leads once you can spend ~$${minDailyDollars}/day or more.`;
    return {
      metaObjective: metaTraffic,
      userFacingReason: reason,
      recommendationReason: reason,
      insistProceedMessage: `You asked for Leads. ${reason} You can proceed with Leads; the campaign may show Learning Limited. Proceed if you want to test at this budget.`,
      shouldAskAovMargin: false,
    };
  }

  return {
    metaObjective: metaLeads,
    userFacingReason: null,
    recommendationReason: null,
    insistProceedMessage: null,
    shouldAskAovMargin: false,
  };
}

/**
 * Message to surface when user insists on an objective despite recommendation.
 * Use when effectiveObjective differs from user's choice and user_insists_on_objective is true.
 */
export function getInsistProceedMessage(rec, requestedObjective, budgetDisplay) {
  return rec.insistProceedMessage ?? rec.recommendationReason ?? null;
}

const GOAL_TO_META = {
  sales: "OUTCOME_SALES",
  leads: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  awareness: "OUTCOME_AWARENESS",
  engagement: "OUTCOME_ENGAGEMENT",
};

const REC_LABELS = {
  OUTCOME_SALES: "Sales",
  OUTCOME_LEADS: "Leads",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
};

const REC_DESCRIPTIONS = {
  OUTCOME_SALES: "Optimizes for people who complete a purchase on your site — Meta finds buyers most likely to convert.",
  OUTCOME_LEADS: "Optimizes for people who submit a form, sign up, or express interest — builds your customer pipeline fast.",
  OUTCOME_TRAFFIC: "Optimizes for link clicks to your site — drives the most visitors at the lowest cost per click.",
  OUTCOME_AWARENESS: "Optimizes for maximum reach — shows your ads to as many people as possible in your target audience.",
  OUTCOME_ENGAGEMENT: "Optimizes for likes, comments, shares, and video views — builds social proof and audience interaction.",
};

/**
 * Build structured goal recommendation for plan document UI.
 * Compares user's chosen objective against what their budget can support.
 *
 * @param {Object} params
 * @param {string} params.userGoal - Inferred goal: "sales"|"leads"|"traffic"|"awareness"|"engagement"
 * @param {number} params.dailyCents - Daily budget in cents
 * @param {number} [params.aovCents] - AOV in cents
 * @param {number} [params.marginPct] - Margin 0-100
 * @param {Object} [params.industryBenchmarks] - Industry-specific benchmarks
 * @returns {{ aligned: boolean, recommended_objective?: string, recommended_label?: string, reasons: string[], conclusion: string }}
 */
export function buildGoalRecommendation({ userGoal, dailyCents, aovCents, marginPct, industryBenchmarks }) {
  const rec = recommendObjective({ userGoal, budgetCents: dailyCents, aovCents, marginPct, industryBenchmarks });
  const eff = getEffectiveBenchmarks(industryBenchmarks);
  const userMeta = GOAL_TO_META[userGoal] || "OUTCOME_LEADS";
  const recMeta = rec.metaObjective;
  const aligned = userMeta === recMeta;
  const budgetDollars = Math.round(dailyCents / 100);

  if (aligned) {
    const knowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective[recMeta];
    return {
      aligned: true,
      reasons: knowledge
        ? [
            `Your $${budgetDollars}/day budget can generate about ${knowledge.eventsNeeded} ${knowledge.eventType}/week`,
            `That's enough data for Meta to learn what works and optimize your campaign`,
          ]
        : [`Your budget supports this objective`],
      conclusion: "Your budget supports this goal.",
    };
  }

  const recLabel = REC_LABELS[recMeta] || "Leads";
  const userKnowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective[userMeta];
  const recKnowledge = OBJECTIVE_BUDGET_KNOWLEDGE.byObjective[recMeta];

  const reasons = [];
  // 1. Explain the "why" — Meta needs 50 data points
  reasons.push(`Meta needs about 50 results per week to learn what works for your ads`);
  // 2. Explain the gap — user's budget won't hit that number
  if (userKnowledge) {
    reasons.push(`At $${budgetDollars}/day, your budget won't have enough data to find the right people`);
  } else {
    reasons.push(`At $${budgetDollars}/day, your budget won't generate enough data for this goal`);
  }
  // 3. The solution — recommended goal can hit 50 events
  if (recKnowledge) {
    const effCostMap = {
      OUTCOME_SALES: eff.DEFAULT_PURCHASE_CPA_CENTS,
      OUTCOME_LEADS: eff.DEFAULT_CPL_CENTS,
      OUTCOME_TRAFFIC: eff.DEFAULT_CPC_CENTS,
    };
    const costPerCents = effCostMap[recMeta] || recKnowledge.typicalCostPerEventCents;
    const costPer = (costPerCents / 100).toFixed(2);
    const singular = recKnowledge.eventType.replace(/s$/, "");
    reasons.push(`${recLabel} costs about $${costPer} per ${singular}, so your budget can reach 50 results`);
  }
  if (aovCents && aovCents > 0) {
    reasons.push(`Based on your around $${Math.round(aovCents / 100)} average order value`);
  }

  return {
    aligned: false,
    recommended_objective: recMeta,
    recommended_label: recLabel,
    description: REC_DESCRIPTIONS[recMeta] || null,
    reasons,
    conclusion: `You can still run with your choice, but ${recLabel} will stretch your budget further.`,
  };
}
