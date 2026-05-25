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
