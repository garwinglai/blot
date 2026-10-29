/**
 * Shared helpers for creative-phase tools.
 *
 * Mirrors the cohort-editing pattern (verifyPlan, loadDraft, writeDraft) over the
 * draft store (lib/ads/cohortDraft/draftStore + draftSave), which keeps a plan's ads
 * as one row each and its build session apart from them.
 */

import { loadDraft as loadStoredDraft, loadLockedState } from "@/lib/ads/cohortDraft/draftStore";
import { saveCreatives, saveLockedState } from "@/lib/ads/cohortDraft/draftSave";
import { getPhaseState, setPhaseState } from "../phaseState";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve the plan_id for a creative-phase tool call from ctx.
 *
 * Tools previously took plan_id from the model's input schema, which exposed
 * a class of bug: with multiple UUIDs in context (active_product_id,
 * campaign_id, etc.) the model sometimes passed the wrong one and the tool
 * 404'd. The plan in scope is fully determined by the conversation's
 * campaign pin — there's no ambiguity — so we read it from ctx instead and
 * remove plan_id from the model's input surface entirely. The model can't
 * pass the wrong UUID if it doesn't pass any UUID.
 *
 * Returns the plan_id string or a JSON-stringified error result the tool
 * can return directly. Callers check `.error` to detect the bail case.
 */
export function resolvePlanId(ctx) {
  const planId = ctx?.creativePhasePlanId || null;
  if (!planId || !UUID_RE.test(planId)) {
    console.warn("[creativePhase:tool] no plan in ctx", { creativePhase: !!ctx?.creativePhase });
    return {
      error: JSON.stringify({
        error: "no_plan_in_context",
        hint: "Creative-phase tools resolve plan_id from conversation context. The conversation isn't pinned to a campaign with an active plan. This shouldn't happen in normal flow — check that creative-phase entry pinned the conversation.",
      }),
    };
  }
  return { planId };
}

export async function verifyPlan(supabase, userId, planId) {
  if (!UUID_RE.test(planId)) return { ok: false, error: "invalid_plan_id" };
  const { data } = await supabase
    .from("campaign_plans")
    .select("id, status, plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return { ok: false, error: "plan_not_found" };
  return { ok: true, plan: data };
}

export async function loadDraft(supabase, userId, planId) {
  return loadStoredDraft(supabase, userId, planId);
}

/**
 * Serialized read-modify-write on one plan's ads.
 *
 * The fan-out build (buildCohortCreatives) runs several boxes concurrently and each one
 * binds its result with a load → mutate → write pair. Two ads that finished 107ms apart
 * once both loaded the same all-empty snapshot, and the second write erased the first
 * ad's bind: the image was generated, paid for and saved, and only the pointer was lost.
 *
 * The store now writes only the ads a mutate CHANGED (draftSave, with `base`), which is
 * what protects against a write from another request. The per-process chain still orders
 * this process's own pairs, so a box that rewrites a sibling it read stays consistent.
 *
 * `mutate(creatives, lockedState)` returns `{ creatives, lockedState? }` to write, or
 * null/undefined to skip. ⚠️ lockedState is written ONLY when the mutate returns one —
 * rewriting the snapshot it read used to roll back a Stop or a lease takeover that landed
 * in between.
 */
const draftWriteChains = new Map();

export async function updateDraft(supabase, userId, planId, mutate) {
  const prev = draftWriteChains.get(planId) || Promise.resolve();
  const run = prev.catch(() => {}).then(async () => {
    const { creatives, locked_state } = await loadStoredDraft(supabase, userId, planId);
    // ⚠️ SNAPSHOT BEFORE THE MUTATE. Callers edit the array they are handed in place
    // (`cur[i] = {...}`), so a base that is the same array would match the result exactly
    // and the save would find nothing to write.
    const base = structuredClone(creatives);
    const next = await mutate(creatives, locked_state);
    if (!next?.creatives) return null;
    const saved = await saveCreatives(supabase, userId, planId, next.creatives, {
      base,
      ...(next.lockedState !== undefined ? { lockedState: next.lockedState } : {}),
    });
    return saved.creatives;
  });
  draftWriteChains.set(planId, run);
  const settle = () => {
    if (draftWriteChains.get(planId) === run) draftWriteChains.delete(planId);
  };
  run.then(settle, settle);
  return run;
}

/**
 * Replace the plan's ads with `creatives`. For seeding a plan; to change some ads, use
 * updateDraft so untouched ads are left alone. The session is written only when
 * `lockedState` is passed (buildCampaign passes {} on purpose to start a fresh build).
 */
export async function writeDraft(supabase, userId, planId, creatives, lockedState) {
  const saved = await saveCreatives(supabase, userId, planId, creatives, {
    ...(lockedState !== undefined ? { lockedState: lockedState || {} } : {}),
  });
  return saved.creatives;
}

/**
 * Read phase_state without touching creatives. Most read-only tools
 * (propose, regenerate-check) want this without paying for the full draft.
 */
export async function readPhaseStateOnly(supabase, userId, planId) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  return { locked_state, phase: getPhaseState(locked_state) };
}

/**
 * Patch phase_state and write back. Preserves the rest of locked_state (per-ad lock
 * booleans). Writes the session ONLY — it used to rewrite every ad too, so each progress
 * tick could undo a picture that had just landed. Returns the new phase state.
 */
export async function patchPhaseState(supabase, userId, planId, patch) {
  const locked_state = await loadLockedState(supabase, userId, planId);
  const nextLocks = setPhaseState(locked_state, patch);
  await saveLockedState(supabase, userId, planId, nextLocks);
  return getPhaseState(nextLocks);
}

/**
 * Propagate the creative phase's confirmed ad + angle counts back into the
 * plan's canonical fields so the brief, budget math, and the cohort never
 * disagree. This is the wire that fixes the "1 angle in the brief, 2 angles
 * after generation" drift: whenever the creative phase settles on counts
 * (confirm_counts, confirm_creative_plan, add_ads) that differ from what the
 * plan promised, the plan is updated to match instead of silently diverging.
 *
 * Writes the v5 native `test_structure` fields when present AND the v4
 * `creative_capacity` fields when present. getAdAndAngleCounts reads
 * test_structure first and creative_capacity as fallback, so updating both
 * keeps every read path consistent whatever shape the plan is. `ads_per_angle`
 * is always DERIVED from the reconciled totals (ceil(ads/angles)) so it can't
 * contradict them, and angles are clamped ≤ ads (the standing invariant).
 *
 * Best-effort by contract: callers should not block the user flow on a sync
 * failure — confirmed_counts on the cohort remains the live source for the
 * creative phase even if this write fails.
 */
export async function syncPlanCounts(supabase, userId, planId, planData, { adCount, angleCount }) {
  const ads = Number(adCount);
  const anglesRaw = Number(angleCount);
  if (!Number.isInteger(ads) || ads < 1 || !Number.isInteger(anglesRaw) || anglesRaw < 1) return;
  const angles = Math.min(anglesRaw, ads); // invariant: never more angles than ads
  const adsPerAngle = Math.ceil(ads / angles);

  const data = planData || {};
  const nextData = { ...data };
  let touched = false;

  if (data.test_structure && typeof data.test_structure === "object") {
    nextData.test_structure = {
      ...data.test_structure,
      ad_count: ads,
      angles_planned: angles,
      ads_per_angle: adsPerAngle,
    };
    touched = true;
  }
  if (data.creative_capacity && typeof data.creative_capacity === "object") {
    nextData.creative_capacity = {
      ...data.creative_capacity,
      total_creatives: ads,
      suggested_angles: angles,
      variants_per_angle: adsPerAngle,
    };
    touched = true;
  }
  if (!touched) return;

  const { error } = await supabase
    .from("campaign_plans")
    .update({ plan_data: nextData })
    .eq("id", planId)
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
}
