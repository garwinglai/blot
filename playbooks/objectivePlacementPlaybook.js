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

/** Knowledge for Blot to surface when criteria don't align. Never block; educate. */
export const OBJECTIVE_BUDGET_KNOWLEDGE = {
  rule: "Meta needs ~50 optimization events in a 7-day window to exit learning and optimize effectively.",
  byObjective: {
    OUTCOME_SALES: {
      eventsNeeded: 50,
      eventType: "purchases",
      typicalCostPerEventCents: 3500,
      minDailyCentsForLearning: 25000,
      minTotal7DayCents: 175000,
    },
    OUTCOME_LEADS: {
      eventsNeeded: 50,
      eventType: "leads",
      typicalCostPerEventCents: 1022,
      minDailyCentsForLearning: 7300,
      minTotal7DayCents: 51100,
    },
    OUTCOME_TRAFFIC: {
      eventsNeeded: 50,
      eventType: "clicks",
      typicalCostPerEventCents: 85,
      minDailyCentsForLearning: 610,
      minTotal7DayCents: 4250,
    },
  },
  ladder: "When budget can't support an objective, recommend the next one that can hit 50 events: Sales → Leads → Traffic.",
  insistMessage:
    "User can proceed with their choice. Surface: what we recommend, why, and that results may be affected (Learning Limited).",
};

/** Default CPL in cents (~$10). Birch/Cropink Jan 2026. */
export const DEFAULT_CPL_CENTS = 1022;

/** Default CPC in cents (~$0.85). Birch Dec 2025. */
export const DEFAULT_CPC_CENTS = 85;

/** User-facing goal keywords. */
const SALES_GOALS = ["sales", "sell", "conversions", "purchases", "revenue"];
const LEADS_GOALS = ["leads", "signups", "contacts", "bookings"];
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
 * @returns {{ metaObjective: string, userFacingReason: string | null, recommendationReason: string | null, insistProceedMessage: string | null, shouldAskAovMargin: boolean }}
 */
export function recommendObjective({
  userGoal,
  budgetCents,
  aovCents,
  marginPct,
  cplCents = DEFAULT_CPL_CENTS,
}) {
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
    return recommendForLeads({ budgetCents, cplCents });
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
