/**
 * The campaign draft an ad idea is for, and which of its ads: the one named, else the open one in
 * the editor, else the first not yet built. Null when this chat has no draft in scope (plain chat).
 */
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { verifyPlan, loadDraft } from "./sharedHelpers";

/** The plan this turn works on, from the creative phase or a planning chat that built one. Pure. */
export const draftPlanId = (ctx) => ctx?.creativePhasePlanId || (ctx?.plan && ctx?.planId) || null;

/** The ad to fill: the one named, else the open one, else the first unbuilt. Pure. */
export function targetAdIndex(creatives, { adIndex = null, activeAdIndex = null } = {}) {
  const open = (i) => creatives.some((c) => c?.ad_index === i && deriveStatus(c) !== "complete");
  if (Number.isInteger(adIndex)) return open(adIndex) ? adIndex : null;
  if (Number.isInteger(activeAdIndex) && open(activeAdIndex)) return activeAdIndex;
  return creatives.find((c) => c && deriveStatus(c) !== "complete")?.ad_index ?? null;
}

/** @returns {Promise<null | { planId, plan, creatives, adIndex: number|null } | { error: string }>} */
export async function loadDraftAdScope(ctx, { adIndex = null } = {}) {
  const planId = draftPlanId(ctx);
  if (!planId) return null;
  const auth = await verifyPlan(ctx.supabase, ctx.userId, planId);
  if (!auth.ok) return { error: auth.error };
  const { creatives } = await loadDraft(ctx.supabase, ctx.userId, planId);
  return { planId, plan: auth.plan, creatives, adIndex: targetAdIndex(creatives, { adIndex, activeAdIndex: ctx.activeAdIndex }) };
}

export const NO_OPEN_AD = JSON.stringify({
  error: "no_open_ad",
  hint: "Every ad in this campaign is already built. Another ad is a budget decision: give your read and get their yes, call add_ad, then offer ideas for the new ad.",
});
