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
