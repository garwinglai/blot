/**
 * v5 Phase F — Plan checkpoint recompute (master §14).
 *
 * Class A: user-actioned change — fires when a v5 lifecycle_action is marked
 *          status='executed'. Future checkpoints downstream of action go
 *          'superseded'; new array anchors to the action's reEvaluateAtDays.
 * Class B/C: deferred to a follow-up — auto-resolved finding regime changes
 *          and major external events (pixel reconnect, plan regen) need
 *          additional trigger plumbing not yet wired.
 *
 * Idempotency: skips when a checkpoint already exists with
 * anchored_to_action_id = action.id (same action = same anchor).
 *
 * Past checkpoints (date ≤ today) NEVER rewritten per master §14 verbatim.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §14, §19 plan_checkpoints v5 columns
 *         | confidence: HIGH.
 */

import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

function dayOffsetIso(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export async function recomputePlanCheckpointsForAction(adminClient, { plan, action }) {
  if (!plan?.id || !action?.id) return null;

  // Idempotency check — already anchored?
  const { data: existing } = await adminClient
    .from("plan_checkpoints")
    .select("id")
    .eq("plan_id", plan.id)
    .eq("anchored_to_action_id", action.id)
    .limit(1);
  if (existing?.length) return { skipped: true, reason: "already_anchored" };

  const row = getActionTypeRow(action.action_type);
  if (!row?.reEvaluateAtDays?.length) return { skipped: true, reason: "no_cadence" };

  const today = new Date().toISOString().slice(0, 10);
  const { data: future } = await adminClient
    .from("plan_checkpoints")
    .select("id, checkpoint_date")
    .eq("plan_id", plan.id)
    .gt("checkpoint_date", today);

  const supersededIds = (future || []).map((c) => c.id);
  if (supersededIds.length) {
    await adminClient
      .from("plan_checkpoints")
      .update({ status: "superseded" })
      .in("id", supersededIds);
  }

  // Build new anchored checkpoints — one per reEvaluateAtDays offset.
  const newRows = row.reEvaluateAtDays.map((days) => ({
    user_id: action.user_id || plan.user_id,
    plan_id: plan.id,
    campaign_id: plan.campaign_id,
    checkpoint_day: days,
    checkpoint_type: "user_action_followup",
    checkpoint_date: dayOffsetIso(days),
    status: "scheduled",
    anchored_to_action_id: action.id,
    supersedes: supersededIds,
    projected_state: {
      action_type: action.action_type,
      branch_id: action.signal_data?.branch_id || null,
      meta_learning_impact: row.metaLearningImpact,
      will_evaluate: action.signal_data?.target_stage || null,
    },
  }));

  const { data: inserted, error } = await adminClient
    .from("plan_checkpoints")
    .insert(newRows)
    .select("id, checkpoint_day");
  if (error) {
    console.error("[recomputePlanCheckpoints] insert:", error.message);
    return { error: error.message };
  }

  await appendAuditEntry(adminClient, plan.id, {
    type: "timeline_reshape",
    trigger_class: "A",
    trigger_action_id: action.id,
    action_type: action.action_type,
    superseded_count: supersededIds.length,
    new_checkpoint_days: row.reEvaluateAtDays,
  });

  return { inserted: inserted?.length || 0, superseded: supersededIds.length };
}

/**
 * Cron-side glue: scan recently-executed v5 actions for this plan that
 * haven't yet had their checkpoints anchored, recompute each.
 */
export async function recomputePlanCheckpointsForExecutedActions(adminClient, { plan }) {
  if (!plan?.campaign_id) return [];
  const lookbackIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: actions } = await adminClient
    .from("lifecycle_actions")
    .select("id, user_id, action_type, executed_at, signal_data")
    .eq("campaign_id", plan.campaign_id)
    .eq("status", "executed")
    .gt("executed_at", lookbackIso)
    .not("signal_data->>finding_stable_id", "is", null);

  const results = [];
  for (const action of (actions || [])) {
    const r = await recomputePlanCheckpointsForAction(adminClient, { plan, action });
    if (r) results.push({ action_id: action.id, ...r });
  }
  return results;
}
