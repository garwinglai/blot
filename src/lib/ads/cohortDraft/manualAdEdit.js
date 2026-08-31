/**
 * manualAdEdit — add / remove ONE ad box on a plan, server-side.
 *
 * Adding an ad is not a blank append: Blot sized the ad count off the budget
 * (each ad needs enough daily spend to deliver), so one more ad changes the
 * math. So a single call does all three writes that keep the plan honest:
 *
 *   1. the box            → creative_cohort_drafts.creatives
 *   2. the plan's count   → plan_data.test_structure.ad_count (+/- 1)
 *   3. the edit ledger    → conversations.metadata.edit_ledger
 *
 * (3) is what surfaces the "Ads 3 → 4 … want me to review these?" card above
 * the composer, so Blot re-checks the budget split against the new count
 * instead of the change landing silently. Same contract as every other manual
 * strategic edit (BLOT-EDIT-LEDGER.md) — it accumulates, it doesn't fire a turn.
 *
 * The API route (manual "Add ad" button) and the `add_ad` chat tool both go
 * through here so the two paths can never drift.
 */

import {
  makeBlankCreative,
  reconcileStatuses,
  isCreativeStarted,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import {
  buildTestStructureUpdate,
  deepMergePlanData,
} from "@/lib/ads/plan/planEditTransforms";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { getAdSets, getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { buildRemoveAdSet } from "@/lib/ads/plan/adSetEditTransforms";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { mergeLedger } from "@/lib/ads/business/editLedger";
import { hasStrategicEdit } from "@/lib/ads/business/restrategizeDiff";

const DRAFT_COLUMNS = "id, plan_id, user_id, creatives, locked_state, created_at, updated_at";

async function loadPlan(supabase, userId, planId) {
  const { data } = await supabase
    .from("campaign_plans")
    .select("id, status, plan_data, conversation_id")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  return data || null;
}

async function loadDraft(supabase, userId, planId) {
  const { data } = await supabase
    .from("creative_cohort_drafts")
    .select(DRAFT_COLUMNS)
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  return data || null;
}

async function saveCreatives(supabase, userId, planId, creatives, lockedState) {
  const { data, error } = await supabase
    .from("creative_cohort_drafts")
    .upsert(
      {
        plan_id: planId,
        user_id: userId,
        creatives: reconcileStatuses(creatives),
        locked_state: lockedState && typeof lockedState === "object" ? lockedState : {},
      },
      { onConflict: "plan_id" },
    )
    .select(DRAFT_COLUMNS)
    .single();
  if (error) throw new Error(error.message);
  return data;
}

/**
 * Write the plan's new ad count and fold the change into the edit ledger.
 *
 * NEVER THROWS. This runs after the ad box is already committed, and the box is
 * the user's actual intent — throwing here 500'd the whole request, so the
 * client rolled its optimistic row back while the server kept the ad. The user
 * saw "couldn't add the ad" next to an ad that had, in fact, been added.
 *
 * On failure the count stays where it was and no ledger row appears, which is
 * honest: the plan genuinely didn't change. `plan: null` tells the caller not to
 * write anything into the plan cache — a stale count is fine, a cache claiming a
 * value the database never took is not. The next add re-reads the stored count
 * and moves on from there, so one dropped sync doesn't compound.
 *
 * @returns {Promise<{plan: Object|null, editLedger: Object|null, synced: boolean}>}
 */
async function syncPlanCount(supabase, userId, plan, nextAdCount, extraPartial = null) {
  const before = plan.plan_data || {};
  // `extraPartial` is a STRUCTURAL change that has to land in the same write as
  // the count it moves — removing an ad set is one. Two separate updates would
  // race, and the loser silently reinstates the ad set the winner just removed.
  const withExtra = extraPartial ? deepMergePlanData(before, extraPartial) : before;
  const after = deepMergePlanData(
    withExtra,
    buildTestStructureUpdate(withExtra, { ads: Math.max(1, nextAdCount) }),
  );

  let updated = null;
  try {
    const { data, error } = await supabase
      .from("campaign_plans")
      .update({ plan_data: after, updated_at: new Date().toISOString() })
      .eq("id", plan.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    updated = data;
  } catch (e) {
    console.error(`[plan/ads] ad-count sync failed planId=${plan.id} — ad kept, count unchanged: ${e?.message}`);
    return { plan: null, editLedger: null, synced: false };
  }

  let editLedger = null;
  if (plan.conversation_id && hasStrategicEdit(before, after)) {
    try {
      const { data: conv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", plan.conversation_id)
        .maybeSingle();
      const merged = mergeLedger(conv?.metadata?.edit_ledger || null, before, after);
      editLedger = { plan_id: plan.id, updated_at: new Date().toISOString(), ...merged };
      await supabase
        .from("conversations")
        .update({ metadata: { ...(conv?.metadata || {}), edit_ledger: editLedger } })
        .eq("id", plan.conversation_id);
      console.info(`[ledger] planId=${plan.id} ad count — ${editLedger.entries.length} pending edit(s)`);
    } catch (e) {
      console.warn(`[ledger] planId=${plan.id} ad-count append failed: ${e?.message}`);
      editLedger = null;
    }
  }

  return { plan: updated, editLedger, synced: true };
}

/**
 * Append one empty ad box to an ad set.
 *
 * @returns {Promise<{ok: true, adIndex: number, adSetIndex: number, adCount: number,
 *                    draft: Object, plan: Object, editLedger: Object|null}
 *                 | {ok: false, error: string}>}
 */
export async function addAdToPlan({ supabase, userId, planId, adSetIndex = 0 }) {
  const plan = await loadPlan(supabase, userId, planId);
  if (!plan) return { ok: false, error: "plan_not_found" };
  if (plan.status === "pushed") return { ok: false, error: "plan_already_pushed" };

  const adSets = getAdSets(plan.plan_data);
  const maxSet = Math.max(0, adSets.length - 1);
  const targetSet = Math.min(Math.max(Number(adSetIndex) || 0, 0), maxSet);

  const draft = await loadDraft(supabase, userId, planId);
  const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];
  // max+1 fills gaps in the MIDDLE (deleting ad 2 of 4 leaves 0,1,3 and the next
  // add is 4), but it DOES hand back the top index: delete the last ad and the
  // next one takes its number. Anything keyed on ad_index therefore has to treat
  // an index as "whichever box holds it right now", never as a durable id for a
  // particular ad — see the prune in CreativeStagedView.
  const adIndex = creatives.reduce((m, c) => Math.max(m, c?.ad_index ?? -1), -1) + 1;

  const next = [
    ...creatives,
    makeBlankCreative({
      ad_index: adIndex,
      ad_set_index: targetSet,
      landing_url: getPlanLandingUrl(plan.plan_data),
    }),
  ];

  const savedDraft = await saveCreatives(supabase, userId, planId, next, draft?.locked_state);
  const persisted = (savedDraft?.creatives || []).some((c) => c?.ad_index === adIndex);
  console.info("[plan/ads] add", {
    plan_id: planId,
    ad_index: adIndex,
    ad_set_index: targetSet,
    creatives_before: creatives.length,
    creatives_after: savedDraft?.creatives?.length ?? null,
    persisted,
  });
  // Bail before touching the plan or the ledger — a count that says 4 with only
  // 3 boxes behind it is worse than a failed click the user can retry.
  if (!persisted) return { ok: false, error: "ad_not_persisted" };

  const { plan: updatedPlan, editLedger, synced } = await syncPlanCount(
    supabase,
    userId,
    plan,
    getAdAndAngleCounts(plan.plan_data).adCount + 1,
  );

  return {
    ok: true,
    adIndex,
    adSetIndex: targetSet,
    adCount: next.length,
    draft: savedDraft,
    plan: updatedPlan,
    editLedger,
    countSynced: synced,
  };
}

/**
 * Remove ad boxes. Either a specific `adIndex`, or trim down to `toCount` by
 * dropping the newest boxes nothing has been built into yet (the Undo path —
 * a box the user already filled is never silently thrown away).
 *
 * @returns {Promise<{ok: true, removed: number[], adCount: number, draft: Object,
 *                    plan: Object, editLedger: Object|null}
 *                 | {ok: false, error: string}>}
 */
export async function removeAdsFromPlan({
  supabase,
  userId,
  planId,
  adIndex = null,
  toCount = null,
}) {
  const plan = await loadPlan(supabase, userId, planId);
  if (!plan) return { ok: false, error: "plan_not_found" };
  if (plan.status === "pushed") return { ok: false, error: "plan_already_pushed" };

  const draft = await loadDraft(supabase, userId, planId);
  const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];

  let removed = [];
  if (adIndex != null) {
    if (creatives.some((c) => c?.ad_index === adIndex)) removed = [adIndex];
  } else if (toCount != null) {
    const target = Math.max(0, Number(toCount) || 0);
    const dropCandidates = creatives
      .filter((c) => !isCreativeStarted(c))
      .sort((a, b) => (b?.ad_index ?? 0) - (a?.ad_index ?? 0))
      .slice(0, Math.max(0, creatives.length - target));
    removed = dropCandidates.map((c) => c.ad_index);
  }

  if (removed.length === 0) {
    // Nothing to remove — and `plan` here is the 4-column row we loaded, not a
    // full one, so hand back null rather than let a partial row overwrite the
    // client's plan cache.
    return {
      ok: true,
      removed: [],
      adCount: creatives.length,
      draft,
      plan: null,
      editLedger: null,
      countSynced: true,
    };
  }

  const next = creatives.filter((c) => !removed.includes(c?.ad_index));
  const savedDraft = await saveCreatives(supabase, userId, planId, next, draft?.locked_state);
  const { plan: updatedPlan, editLedger, synced } = await syncPlanCount(
    supabase,
    userId,
    plan,
    getAdAndAngleCounts(plan.plan_data).adCount - removed.length,
  );

  return {
    ok: true,
    removed,
    adCount: next.length,
    draft: savedDraft,
    plan: updatedPlan,
    editLedger,
    countSynced: synced,
  };
}

/**
 * Remove an ad set AND the ads inside it.
 *
 * ⚠️ THE ADS USED TO SURVIVE, AND NOBODY WAS TOLD. `buildRemoveAdSet` only ever
 * edited plan_data; the ad boxes live on a different row (creative_cohort_drafts)
 * keyed by `ad_set_index`, and nothing rewrote them. So deleting ad set 1 of 2
 * left its ads pointing at an index that no longer existed, `getCreativeAdSetIndex`
 * clamped them into the surviving set, and three ads the owner thought they had
 * just deleted reappeared under a different ad set with the budget re-split
 * around them. An ad set is the box its ads live in: deleting it deletes them.
 *
 * @returns {Promise<{ok: true, removedAdSetIndex: number, removedAds: number[],
 *                    adCount: number, draft: Object, plan: Object,
 *                    editLedger: Object|null}
 *                 | {ok: false, error: string}>}
 */
export async function removeAdSetFromPlan({ supabase, userId, planId, adSetIndex }) {
  const plan = await loadPlan(supabase, userId, planId);
  if (!plan) return { ok: false, error: "plan_not_found" };
  if (plan.status === "pushed") return { ok: false, error: "plan_already_pushed" };

  const adSets = getAdSets(plan.plan_data);
  /**
   * ⚠️ NO COERCION. `Number(null)` and `Number("")` are both 0, which is a valid
   * index — so a call that forgot to pass one would delete the FIRST ad set and
   * its ads. On a destructive operation an absent argument has to be an error,
   * never a default. (The route validates too; this is the half that can't be
   * bypassed by a future caller.)
   */
  if (typeof adSetIndex !== "number" || !Number.isInteger(adSetIndex)) {
    return { ok: false, error: "ad_set_not_found" };
  }
  const index = adSetIndex;
  if (index < 0 || index >= adSets.length) {
    return { ok: false, error: "ad_set_not_found" };
  }
  // Meta has no campaign without one, and buildRemoveAdSet refuses too — catch it
  // here so the caller gets a reason instead of a silent no-op.
  if (adSets.length <= 1) return { ok: false, error: "last_ad_set" };

  const draft = await loadDraft(supabase, userId, planId);
  const creatives = Array.isArray(draft?.creatives) ? draft.creatives : [];

  // Resolve every box against the plan AS IT STANDS NOW — getCreativeAdSetIndex
  // is what every other reader uses, and it infers a set for a box that never
  // stored one. Then drop this set's boxes and shift the rest down, since an
  // ad_set_index is a position into the ad-set array and removal moves them.
  //
  // The resolved index is written back on purpose: removal changes what the
  // inference would produce next time, so leaving it implicit would silently
  // re-home boxes later that nobody asked to move.
  const removedAds = [];
  const nextCreatives = [];
  for (const c of creatives) {
    const at = getCreativeAdSetIndex(c, plan.plan_data);
    if (at === index) {
      removedAds.push(c?.ad_index);
      continue;
    }
    nextCreatives.push({ ...c, ad_set_index: at > index ? at - 1 : at });
  }

  /**
   * ⚠️ THE PLAN IS WRITTEN FIRST HERE, THE OPPOSITE ORDER TO addAdToPlan.
   * There, the ad box is the user's intent and a failed count sync is survivable.
   * Here the ads are what the call DESTROYS, so the write that can fail has to go
   * first: delete the boxes before the plan and a failed plan write leaves an ad
   * set standing with its ads gone, which nothing can undo. This order's worst
   * case is the reverse — the set is gone and its boxes linger — and that is
   * merely the behaviour that existed before this function, which the clamp in
   * getCreativeAdSetIndex already absorbs.
   */
  const { plan: updatedPlan, editLedger, synced } = await syncPlanCount(
    supabase,
    userId,
    plan,
    getAdAndAngleCounts(plan.plan_data).adCount - removedAds.length,
    buildRemoveAdSet(plan.plan_data, index),
  );
  if (!synced) return { ok: false, error: "plan_write_failed" };

  // Written even when this set held no ads: the shift above re-pinned every
  // surviving box's ad_set_index, and those have to persist with the removal.
  let savedDraft = draft;
  if (creatives.length > 0) {
    savedDraft = await saveCreatives(supabase, userId, planId, nextCreatives, draft?.locked_state);
  }

  console.info("[plan/ad-sets] remove", {
    plan_id: planId,
    ad_set_index: index,
    ad_sets_before: adSets.length,
    removed_ads: removedAds.length,
    creatives_after: nextCreatives.length,
  });

  return {
    ok: true,
    removedAdSetIndex: index,
    removedAds,
    adCount: nextCreatives.length,
    draft: savedDraft,
    plan: updatedPlan,
    editLedger,
  };
}
