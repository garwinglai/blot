/**
 * The research behind a campaign, saved on the conversation.
 *
 * Tool results do not reach the next turn, so everything the strategy is argued from
 * has to live here: the owner's intake, what each source returned, what is missing and
 * what could not be seen. Scoped to one product — research for another product says
 * nothing about this one.
 */
import { buildProductSection } from "./productSection";
import { mergeConversationKey } from "../mergeConversationKey";
import { buildCreativesSection } from "./creativesSection";
import { splitAskedGaps } from "./gaps";

export const CAMPAIGN_RESEARCH_KEY = "campaign_research";
export const RESEARCH_VERSION = 1;

export const OBJECTIVES = Object.freeze(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]);

/** Where a lead is captured: on their own site, or in a form inside Facebook or Instagram. */
export const LEAD_DESTINATIONS = Object.freeze(["WEBSITE", "INSTANT_FORM"]);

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

/**
 * Research is still missing something worth stopping the build for.
 *
 * ⚠️ BLOCKING GAPS ONLY, THOUGH THE RECORD KEEPS THEM ALL. The others are not dropped —
 * they are what the handoff reports once the draft exists ("I priced this on category
 * averages because I don't have your margin"). Filtering them out of the RECORD instead
 * would make the handoff blind to exactly the things it exists to say.
 */
export function hasOpenGaps(record) {
  return Boolean(splitAskedGaps(record?.gaps).asked.length) && !record?.continued_without_at;
}

/**
 * Where a lead campaign's leads go, DERIVED rather than asked.
 *
 * ⚠️ THIS USED TO BE A STEP OF ITS OWN, and owner call 2026-09-18 removed it: a product
 * with a website link sends people there, and one without uses an Instant Form. That is
 * the answer nearly every owner gave, and asking cost a round trip to hear it.
 *
 * The owner's own words still win. They can say "use a form" or "send them to my site"
 * at any point and verifyIntake reads it (ownerChoseDestination), so `intake` arrives
 * here already carrying their choice and nothing below overwrites it.
 *
 * Only for campaigns where leads are the result. Setting it on a sales campaign would be
 * a field nothing reads, saying something nobody decided. Pure.
 */
export function settleLeadDestination(intake, sections) {
  if (intake?.lead_destination) return intake;
  const leads = Boolean(sections?.economics?.leads_likely) || intake?.objective === "LEADS";
  if (!leads) return intake;
  return { ...intake, lead_destination: sections?.page?.url ? "WEBSITE" : "INSTANT_FORM" };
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
    }),
  });
}

/**
 * Has the product changed since research read it? Owner call 2026-09-30: a number settled in chat
 * has to reach what Blot reads, not only the copy.
 *
 * ⚠️ COMPARED AGAINST THE LIVE ROW, NOT FLAGGED BY WHOEVER WROTE IT. The owner can change the
 * product through Blot (save_product_details), the product panel, or a store sync, and a flag set
 * by one writer misses the other two. The snapshot already holds what research read, so the same
 * builder run on the row today says whether anything it priced from has moved. The strategy
 * itself always prices on the live row (recordStrategy); this keeps [RESEARCH], its break-even and
 * its gaps, in step with it. Pure.
 */
const PRICED_FROM = ["price_display", "typical_order_display", "margin_pct", "type", "url"];

export function productMoved(research, row) {
  const was = research?.sections?.product;
  if (!was?.found || !row) return false;
  const now = buildProductSection(row, { currency: research.intake?.currency || "USD" });
  return PRICED_FROM.some((k) => (was[k] ?? null) !== (now[k] ?? null));
}

/**
 * What the owner has shared, as of NOW rather than as of when research ran.
 *
 * ⚠️ RESEARCH IS A SNAPSHOT, AND THIS ONE SECTION KEEPS MOVING. Everything else research
 * reads is fixed for the campaign — the product, the page, the account, the competitors.
 * What the owner has shared is not: they can drop an ad into the thread on any turn, and
 * the assets step exists precisely to ask about one they just dropped in.
 *
 * Live 2026-09-21, conversation fea78ec6: research ran at 19:57 with nothing shared. The
 * owner dropped an ad in at 20:10 and said "use it as reference" at 20:11. The assets step
 * read the 19:57 snapshot, found no picture by that id, dropped the choice as naming
 * something they never shared, and returned null — so the step never closed. With it still
 * open the turn carried NO step tools, and Blot, asked for ads by an owner who had just
 * answered, wrote them as prose: no angles record, no grouping, no image prompts, and copy
 * nothing measured, at 261 and 279 characters against a 125-character cut.
 *
 * One stored place, kept current, rather than a second live read alongside it — the ads
 * step and [RESEARCH] read this same section to say what each picture SHOWS.
 *
 * Only ever grows the list, and writes nothing when nothing is new.
 *
 * @returns {Promise<Array>} the shared creatives as they stand now.
 */
export async function refreshSharedCreatives({
  supabase, userId, conversationId, conversation, productId, sharedImages = [], referenceUrls = [],
}) {
  const research = readResearch(conversation, { productId });
  if (!research) return [];
  const stored = research.sections?.creatives || {};
  const fresh = buildCreativesSection({ sharedImages, referenceUrls });
  const known = new Map((stored.shared || []).map((c) => [c?.asset_id, c]));
  // A picture read again with more to say (a newer vision read) counts as new too. The url
  // is left out of the comparison: it is signed afresh on every turn.
  const richer = (c) => (c.tags && !known.get(c.asset_id)?.tags) || (c.name && !known.get(c.asset_id)?.name);
  const grown = fresh.shared.some((c) => !known.has(c.asset_id) || richer(c))
    || fresh.references.length > (stored.references || []).length;
  if (!grown) return stored.shared || [];

  await mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_RESEARCH_KEY,
    // Scoped like every other write here: a record for another product is not ours to edit.
    mutate: (existing) => (existing?.product_id === productId
      ? { ...existing, sections: { ...(existing.sections || {}), creatives: fresh } }
      : null),
  });
  return fresh.shared;
}

/** What the "continue without" button sends. Matched exactly, so it needs no model. */
export const CONTINUE_WITHOUT_TEXT = "Continue without these";

/**
 * The owner chose to go ahead without fixing what was missing.
 *
 * `unasked` when they went ahead before the questions were ever put to them, so every
 * later turn says they were never asked rather than skipped by choice.
 */
export async function markContinuedWithout({ supabase, userId, conversationId, conversation, nowIso, unasked = false }) {
  return mergeConversationKey({
    supabase, userId, conversationId, conversation,
    key: CAMPAIGN_RESEARCH_KEY,
    mutate: (existing) => (existing ? { ...existing, continued_without_at: nowIso || new Date().toISOString(), questions_unasked: unasked } : null),
  });
}
