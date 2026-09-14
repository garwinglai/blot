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

/** The three things a campaign needs before any research is worth running. */
export function normalizeIntake({
  dailyBudgetCents = null, budgetDeferred = false, goal = null, objective = null, currency = "USD",
} = {}) {
  const budget = Number.isInteger(dailyBudgetCents) && dailyBudgetCents > 0 ? dailyBudgetCents : null;
  const upper = typeof objective === "string" ? objective.replace(/^OUTCOME_/, "").toUpperCase() : null;
  return {
    daily_budget_cents: budget,
    budget_deferred: !budget && Boolean(budgetDeferred),
    goal: typeof goal === "string" && goal.trim() ? goal.trim() : null,
    objective: OBJECTIVES.includes(upper) ? upper : null,
    currency: currency || "USD",
  };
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

export async function persistResearch({
  supabase, userId, conversationId, conversation, productId, intake, sections, gaps, blindTo, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: () => ({
      version: RESEARCH_VERSION,
      product_id: productId,
      intake,
      sections,
      gaps: gaps || [],
      blind_to: blindTo || [],
      gathered_at: at,
      continued_without_at: null,
    }),
  });
}

/** The owner chose to go ahead without fixing what was missing. */
export async function markContinuedWithout({ supabase, userId, conversationId, conversation, nowIso }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: (existing) => (existing ? { ...existing, continued_without_at: nowIso || new Date().toISOString() } : null),
  });
}
