/**
 * persistLivingState — write the analyzer's evolved strategic thread back onto
 * the plan (P7, the living plan). This is the WRITE half of the loop: the analyzer
 * read the prior living_state as context, judged the campaign, and returned a
 * plan_update; here we fold it into plan_data and persist.
 *
 * Reuses the proven write path (the same read-modify-write + append_plan_audit_entry
 * the cron phase-transition uses). Best-effort by contract: a write failure logs and
 * returns { written: false } — it must NEVER break the analysis (the read, the
 * health row, and the recommendations already persisted before this runs).
 *
 * HITL note: this records Blot's ASSESSMENT (thesis status, decisions it drew,
 * what it's watching for) — not an action on Meta. Every real change still routes
 * through lifecycle_actions → user approval.
 */
import { applyLivingStateUpdate, livingStateWarrantsVersionBump } from "@/lib/ads/plan/livingState";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

/**
 * @param {{
 *   adminClient: Object,
 *   planRow: { id: string, plan_data: Object, version?: number } | null,
 *   planUpdate: Object | null,   // the analyzer's plan_update (raw LLM output)
 *   runAt: string,               // the analysis run timestamp
 * }} args
 * @returns {Promise<{ written: boolean, bumped?: boolean, reason?: string, living_state?: Object }>}
 */
export async function persistLivingState({ adminClient, planRow, planUpdate, runAt }) {
  if (!adminClient || !planRow?.id) return { written: false, reason: "no_plan_row" };
  if (!planUpdate) return { written: false, reason: "no_update" };

  const prev = planRow.plan_data || {};
  const next = applyLivingStateUpdate(prev, planUpdate, { at: runAt, by: "analysis" });
  // applyLivingStateUpdate returns the SAME reference on a no-op (nothing worth
  // writing) — skip the round-trip entirely so a read-only analysis is free.
  if (next === prev) return { written: false, reason: "noop" };

  const bumped = livingStateWarrantsVersionBump(prev, next);
  const nextVersion = bumped ? (planRow.version || 1) + 1 : (planRow.version || 1);

  const update = { plan_data: next, last_analyzed_at: runAt };
  if (bumped) update.version = nextVersion;

  const { error } = await adminClient.from("campaign_plans").update(update).eq("id", planRow.id);
  if (error) {
    console.warn("[analyzer] living_state write failed:", error.message);
    return { written: false, reason: "db_error" };
  }

  // Audit entry so the plan's history shows the thread evolving. A material change
  // (thesis flip / new decision) is a version_bump; a routine watch-list refresh is
  // a lighter living_state_updated entry. Best-effort — never fail the analysis on it.
  try {
    await appendAuditEntry(adminClient, planRow.id, {
      action: bumped ? "version_bump" : "living_state_updated",
      version: nextVersion,
      trigger: "analysis_living_state",
      action_type: "blot_auto",
      thesis_status: next.living_state?.thesis_status || null,
      phase: next.living_state?.phase || null,
      by: "blot",
      at: runAt,
    });
  } catch (err) {
    console.warn("[analyzer] living_state audit append failed:", err.message);
  }

  return { written: true, bumped, living_state: next.living_state };
}
