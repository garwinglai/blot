/**
 * v5 Phase F — recordDetectedUserAction
 *
 * Master §15 + §11: when Meta sync detects a manual edit the user made in
 * Ads Manager (or anywhere outside Blot's surface), record a row in
 * lifecycle_actions with action_type='detected_user_action' so the analyzer's
 * suppression gate treats it identically to a Blot-mediated action. Without
 * this, the next analyzer tick would fire findings the user already addressed
 * — exactly the "noise after a manual fix" failure mode §15 forbids.
 *
 * Sub-type inference: status flip pattern → the closest action-type row whose
 * cadence/suppression we should borrow. Conservative — unknown transitions
 * fall back to the catch-all detected_user_action cadence (3,7).
 *
 * Row shape:
 *   - status='executed' (the change has already happened in Meta)
 *   - signal_data.suppress_findings_on = inferred row's suppression keys
 *     (analyzer reads this to skip stages — see analyzer.js:36)
 *   - suppression_until = now + last cadence day (or 30d for terminal)
 *
 * Source: BLOT-V5-ARCHITECTURE.md §15, §11 | confidence: HIGH
 */

import { getActionTypeRow } from "@/lib/ads/business/actionTypeTable";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TERMINAL_SUPPRESSION_DAYS = 30;

export function inferActionEquivalent(oldStatus, newStatus) {
  if (newStatus === "paused" && oldStatus !== "paused") return "pause_campaign";
  if (newStatus === "live" && oldStatus === "paused") return "unpause_campaign";
  return null;
}

function resolveCadence(inferredRow, fallbackRow) {
  // An inferred row WITH an empty cadence is terminal (e.g., pause_campaign) —
  // honor that instead of borrowing the catch-all (3,7), so the row reflects
  // "no re-evaluation planned" and gets a long-window terminal suppression.
  if (inferredRow) return { days: inferredRow.reEvaluateAtDays || [], terminal: (inferredRow.reEvaluateAtDays || []).length === 0 };
  return { days: fallbackRow?.reEvaluateAtDays || [], terminal: false };
}

export async function recordDetectedUserAction(adminClient, { userId, campaignId, change }) {
  const inferred = inferActionEquivalent(change.oldStatus, change.newStatus);
  const inferredRow = inferred ? getActionTypeRow(inferred) : null;
  const fallbackRow = getActionTypeRow("detected_user_action");

  const { days: cadence, terminal } = resolveCadence(inferredRow, fallbackRow);
  const windowDays = terminal ? TERMINAL_SUPPRESSION_DAYS : (cadence[cadence.length - 1] || TERMINAL_SUPPRESSION_DAYS);
  const detectedAt = new Date().toISOString();
  const suppressionUntil = new Date(Date.now() + windowDays * MS_PER_DAY).toISOString();

  return adminClient.from("lifecycle_actions").insert({
    user_id: userId,
    campaign_id: campaignId,
    entity_type: "campaign",
    entity_id: campaignId,
    action_type: "detected_user_action",
    severity: "info",
    status: "executed",
    executed_at: detectedAt,
    re_evaluation_schedule: { days: cadence },
    suppression_until: suppressionUntil,
    meta_learning_impact: inferredRow?.metaLearningImpact || fallbackRow?.metaLearningImpact || "unknown",
    signal_data: {
      source: "meta_sync",
      detected_at: detectedAt,
      detected_change: { from: change.oldStatus, to: change.newStatus },
      inferred_action_type: inferred,
      suppress_findings_on: inferredRow?.suppressFindingsOn || fallbackRow?.suppressFindingsOn || [],
      campaign_name: change.name || null,
    },
  });
}
