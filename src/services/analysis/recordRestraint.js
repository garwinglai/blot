/**
 * Restraint signal recorder.
 *
 * The pipeline already has many gates that *don't* fire actions —
 * learning-phase blocks, cooldown windows, grace periods after scaling,
 * acceleration burn-in, etc. Today these decisions are silent. The
 * editorial Overview surfaces them under "What Blot is not doing" so
 * the user knows the system is actively thinking about their money.
 *
 * Implementation: piggyback on campaign_plans.audit_log via the existing
 * appendAuditEntry helper. No new column, no new table.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";

/**
 * Append a restraint entry to the plan's audit_log.
 *
 * @param {object} supabase
 * @param {string} planId — campaign_plans.id (uuid)
 * @param {object} args
 * @param {string} args.trigger — short identifier (e.g. "scale_blocked", "diagnosis_blocked_learning")
 * @param {string} args.gate — which gate blocked the action (e.g. "learning_phase", "scaling_cooldown")
 * @param {string} args.reason — human-readable reason for the user-facing surface
 * @param {object} [args.snapshot] — optional metric snapshot supporting the decision
 */
export async function recordRestraint(supabase, planId, { trigger, gate, reason, snapshot }) {
  if (!planId) return;
  await appendAuditEntry(supabase, planId, {
    action: "restraint",
    trigger,
    gate,
    reason,
    snapshot: snapshot || null,
    by: "blot",
  });
}
