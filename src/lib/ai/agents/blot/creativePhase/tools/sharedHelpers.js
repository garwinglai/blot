/**
 * Shared helpers for creative-phase tools.
 *
 * Mirrors the cohort-editing pattern (verifyPlan, loadDraft, writeDraft) but
 * preserves the phase_state slot on locked_state through every write so the
 * state machine survives concurrent tool calls.
 */

import { reconcileStatuses } from "@/lib/ads/cohortDraft/cohortDraftShape";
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
  const { data } = await supabase
    .from("creative_cohort_drafts")
    .select("creatives, locked_state")
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  return {
    creatives: Array.isArray(data?.creatives) ? data.creatives : [],
    locked_state: data?.locked_state || {},
  };
}

/**
 * Serialized read-modify-write on one plan's draft.
 *
 * `writeDraft` blind-upserts the WHOLE creatives array, so a load → mutate →
 * write pair is only safe if nothing else writes in between. The fan-out build
 * (buildCohortCreatives) runs several boxes concurrently and each one binds its
 * result with exactly that pair — re-loading immediately before writing narrows
 * the window but does not close it. Two ads that finished 107ms apart is enough:
 * both loaded the same all-empty snapshot, both wrote, and the second write
 * silently erased the first ad's bind. The image was generated, paid for, and
 * saved to `assets`; only the pointer to it was lost, so the box came back empty
 * with no error anywhere and the run still reported every ad built.
 *
 * The chain makes those pairs atomic with respect to each OTHER, which is the
 * case that actually bit. It's per-process, so it does NOT protect against a
 * concurrent write from a different request (a user editing a field mid-build) —
 * that needs a version column on the row, which is a schema change.
 *
 * `mutate(creatives, lockedState)` returns `{ creatives, lockedState? }` to
 * write, or null/undefined to skip the write entirely.
 */
const draftWriteChains = new Map();

export async function updateDraft(supabase, userId, planId, mutate) {
  const prev = draftWriteChains.get(planId) || Promise.resolve();
  const run = prev.catch(() => {}).then(async () => {
    const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
    const next = await mutate(creatives, locked_state);
    if (!next?.creatives) return null;
    return writeDraft(supabase, userId, planId, next.creatives, next.lockedState ?? locked_state);
  });
  draftWriteChains.set(planId, run);
  const settle = () => {
    if (draftWriteChains.get(planId) === run) draftWriteChains.delete(planId);
  };
  run.then(settle, settle);
  return run;
}

export async function writeDraft(supabase, userId, planId, creatives, lockedState) {
  const normalized = reconcileStatuses(creatives);
  const { error } = await supabase
    .from("creative_cohort_drafts")
    .upsert(
      {
        plan_id: planId,
        user_id: userId,
        creatives: normalized,
        locked_state: lockedState || {},
        updated_at: new Date().toISOString(),
      },
      { onConflict: "plan_id" },
    );
  if (error) throw new Error(error.message);
  return normalized;
}

/**
 * Read phase_state without touching creatives. Most read-only tools
 * (propose, regenerate-check) want this without paying for the full draft.
 */
export async function readPhaseStateOnly(supabase, userId, planId) {
  const { locked_state } = await loadDraft(supabase, userId, planId);
  return { locked_state, phase: getPhaseState(locked_state) };
}

/**
 * Patch phase_state and write back. Preserves the rest of locked_state
 * (per-ad lock booleans). Returns the new phase state.
 */
export async function patchPhaseState(supabase, userId, planId, patch) {
  const { creatives, locked_state } = await loadDraft(supabase, userId, planId);
  const nextLocks = setPhaseState(locked_state, patch);
  await writeDraft(supabase, userId, planId, creatives, nextLocks);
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
