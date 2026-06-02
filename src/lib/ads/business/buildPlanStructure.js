/**
 * Deterministic builder for the chat-side "How we structured your plan" section.
 *
 * Educates the user on how Meta's algorithm works and how Blot sized the plan
 * to fit it. Reads already-computed plan fields. No LLM calls.
 *
 * Voice rules:
 * - No tildes, no em dashes, no semicolons.
 * - Meta jargon (learning phase, conversions, CPA) is always paired with a
 *   plain-English line right after.
 * - Short sentences. 5 words over 15 when possible.
 */

import { getAdSetsFromPlan } from "@/lib/ads/draft";

const dollars = (cents) => (cents == null ? null : Math.round(cents / 100));
const fmtMoney = (cents) => {
  const d = dollars(cents);
  return d == null ? "" : `$${d.toLocaleString("en-US")}`;
};

function objectiveLabel(metaObjective) {
  if (metaObjective === "OUTCOME_SALES") return "Sales";
  if (metaObjective === "OUTCOME_LEADS") return "Leads";
  if (metaObjective === "OUTCOME_TRAFFIC") return "Traffic";
  if (metaObjective === "OUTCOME_AWARENESS") return "Awareness";
  if (metaObjective === "OUTCOME_ENGAGEMENT") return "Engagement";
  return "Conversions";
}

function eventNoun(metaObjective) {
  if (metaObjective === "OUTCOME_SALES") return "sale";
  if (metaObjective === "OUTCOME_LEADS") return "lead";
  if (metaObjective === "OUTCOME_TRAFFIC") return "click";
  return "conversion";
}

function plainGoal(event) {
  if (event === "sale") return "people most likely to buy from you";
  if (event === "lead") return "people most likely to fill out your form";
  if (event === "click") return "people most likely to click through";
  return "people most likely to convert";
}

/**
 * @param {object} planData - The full plan_data object.
 * @returns {string} - Markdown text section. Empty string if no plan.
 */
export function buildPlanStructureText(planData) {
  if (!planData) return "";

  const dailyBudget = fmtMoney(planData.daily_budget_cents);
  const objective = objectiveLabel(planData.objective);
  const event = eventNoun(planData.objective);
  const eventPlural = `${event}s`;
  const lp = planData.learning_phase || {};
  const projectedPerDay = lp.projected_events_per_day;
  const daysToExit = lp.days_to_exit;
  const adSetCount = getAdSetsFromPlan(planData).length;
  const refresh = planData.refresh_cadence;

  const summary =
    `Meta's algorithm needs around 50 ${eventPlural} in your first 7 days to learn who your buyers are. `
    + `Meta calls this the learning phase. Your ${dailyBudget} a day budget is sized to hit that mark. `
    + `If we don't hit 50 ${eventPlural} that week, Meta never figures out who to target, so your ad costs stay higher and your ${eventPlural} stay lower for the rest of the campaign.`;

  const bullets = [];

  bullets.push(
    `**Daily budget:** ${dailyBudget} a day${adSetCount ? `, on ${adSetCount} ad set${adSetCount > 1 ? "s" : ""}` : ""}.`
  );

  bullets.push(
    `**Goal:** Find ${plainGoal(event)}. Meta calls this ${objective}.`
  );

  if (projectedPerDay != null && daysToExit != null) {
    const perDay = Math.round(projectedPerDay);
    bullets.push(
      `**First week:** Projected around ${perDay} ${eventPlural} a day. Should clear Meta's 50-${event} learning bar in about ${daysToExit} day${daysToExit === 1 ? "" : "s"}.`
    );
  } else {
    bullets.push(
      `**First week:** Meta needs to see around 50 ${eventPlural} to exit learning and start performing well.`
    );
  }

  bullets.push(
    `**After that:** Blot checks performance every day. We scale what's working and swap in fresh creative if cost per ${event} starts climbing${refresh ? ` (we usually refresh every ${refresh})` : ""}.`
  );

  return `**How we structured your plan**\n\n${summary}\n\n` + bullets.map((b) => `- ${b}`).join("\n");
}
