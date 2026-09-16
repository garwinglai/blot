/**
 * The research behind a campaign, saved on the conversation.
 *
 * Tool results do not reach the next turn, so everything the strategy is argued from
 * has to live here: the owner's intake, what each source returned, what is missing and
 * what could not be seen. Scoped to one product — research for another product says
 * nothing about this one.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_RESEARCH_KEY = "campaign_research";
export const RESEARCH_VERSION = 1;

export const OBJECTIVES = Object.freeze(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]);

/** Where a lead is captured: on their own site, or in a form inside Facebook or Instagram. */
export const LEAD_DESTINATIONS = Object.freeze(["WEBSITE", "INSTANT_FORM"]);

export { DESTINATION_REPLIES } from "../choiceReplies";

/** The three things a campaign needs before any research is worth running. */
const positiveInt = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : null);

export function normalizeIntake({
  dailyBudgetCents = null, budgetDeferred = false, goal = null, goalDeferred = false, objective = null, currency = "USD",
  closeRatePct = null, leadValueCents = null, statedCostPerResultCents = null, leadDestination = null,
} = {}) {
  const budget = positiveInt(dailyBudgetCents);
  const upper = typeof objective === "string" ? objective.replace(/^OUTCOME_/, "").toUpperCase() : null;
  const cleanGoal = typeof goal === "string" && goal.trim() ? goal.trim() : null;
  return {
    daily_budget_cents: budget,
    budget_deferred: !budget && Boolean(budgetDeferred),
    goal: cleanGoal,
    goal_deferred: !cleanGoal && Boolean(goalDeferred),
    objective: OBJECTIVES.includes(upper) ? upper : null,
    currency: currency || "USD",
    close_rate_pct: closeRatePct > 0 && closeRatePct <= 100 ? closeRatePct : null,
    lead_value_cents: positiveInt(leadValueCents),
    stated_cost_per_result_cents: positiveInt(statedCostPerResultCents),
    lead_destination: LEAD_DESTINATIONS.includes(leadDestination) ? leadDestination : null,
  };
}

/**
 * This turn's verified intake over the saved one: a value the owner just said replaces
 * the old one, and a turn that said nothing about the budget keeps the budget.
 */
export function mergeIntake(saved, verified, { currency } = {}) {
  const s = saved || {};
  const v = verified || {};
  const newBudget = Boolean(v.daily_budget_cents || v.budget_deferred);
  const newGoal = Boolean(v.goal || v.goal_deferred || v.objective_named);
  return normalizeIntake({
    dailyBudgetCents: newBudget ? v.daily_budget_cents : s.daily_budget_cents,
    budgetDeferred: newBudget ? v.budget_deferred : s.budget_deferred,
    goal: newGoal ? v.goal : s.goal,
    goalDeferred: newGoal ? v.goal_deferred : s.goal_deferred,
    objective: v.objective_named || (newGoal ? null : s.objective),
    currency: currency || s.currency,
    closeRatePct: v.close_rate_pct ?? s.close_rate_pct,
    leadValueCents: v.lead_value_cents ?? s.lead_value_cents,
    statedCostPerResultCents: v.stated_cost_per_result_cents ?? s.stated_cost_per_result_cents,
    leadDestination: v.lead_destination ?? s.lead_destination,
  });
}

export function readResearch(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_RESEARCH_KEY];
  if (!record || typeof record !== "object") return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

/** Research that is still missing something the owner has not waved through. */
export function hasOpenGaps(record) {
  return Boolean(record?.gaps?.length) && !record?.continued_without_at;
}

/**
 * A lead campaign that hasn't settled where its leads go: a website or an Instant Form. Its
 * own step, after research and before the other questions. Going ahead without it leaves the
 * call to the strategy and waives only this question.
 */
export function destinationOpen(record) {
  if (!record?.sections) return false;
  const leads = Boolean(record.sections.economics?.leads_likely) || record.intake?.objective === "LEADS";
  return leads && !record.intake?.lead_destination && !record.destination_waived_at;
}

/**
 * A re-read keeps the owner's "go ahead without it" unless it found something missing
 * they haven't seen yet: waving through a missing margin isn't waving through a
 * disconnected ad account.
 */
export function keepsContinuedWithout(existing, productId, gaps) {
  if (!existing?.continued_without_at || existing.product_id !== productId) return null;
  const seen = new Set((existing.gaps || []).map((g) => g.id));
  return (gaps || []).every((g) => seen.has(g.id)) ? existing.continued_without_at : null;
}

export async function persistResearch({
  supabase, userId, conversationId, conversation, productId, intake, sections, gaps, blindTo, productSkipped = [], nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: (existing) => ({
      version: RESEARCH_VERSION,
      product_id: productId,
      intake,
      sections,
      gaps: gaps || [],
      blind_to: blindTo || [],
      // Product details the owner went ahead without in the product step.
      product_skipped: productSkipped || [],
      gathered_at: at,
      continued_without_at: keepsContinuedWithout(existing, productId, gaps),
      questions_unasked: Boolean(keepsContinuedWithout(existing, productId, gaps) && existing?.questions_unasked),
      destination_waived_at: existing?.product_id === productId ? existing.destination_waived_at || null : null,
    }),
  });
}

/** What the "continue without" button sends. Matched exactly, so it needs no model. */
export const CONTINUE_WITHOUT_TEXT = "Continue without these";

/** The owner chose to go ahead without fixing what was missing. */
/**
 * `unasked` when they went ahead before the questions were ever put to them (from where
 * leads go), so every later turn says they were never asked rather than skipped by choice.
 */
export async function markContinuedWithout({ supabase, userId, conversationId, conversation, nowIso, unasked = false }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: (existing) => (existing ? { ...existing, continued_without_at: nowIso || new Date().toISOString(), questions_unasked: unasked } : null),
  });
}

/** The owner went ahead without choosing where leads go, so the strategy makes the call. */
export async function markDestinationWaived({ supabase, userId, conversationId, conversation, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: (existing) => (existing ? { ...existing, destination_waived_at: nowIso || new Date().toISOString() } : null),
  });
}
