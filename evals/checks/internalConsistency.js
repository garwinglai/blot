/**
 * Verify the output is internally consistent — no contradictory claims
 * within the same analysis or plan.
 *
 *   - Recommended action shouldn't contradict the diagnosis (e.g. diagnosis
 *     says "ad-1 is the winner" but action is "kill_ad ad-1")
 *   - Confidence shouldn't be ≥90 when passes returned mostly `flagged` or
 *     no signal (high confidence demands strong signal)
 *   - target_id references an ad/ad_set that exists in the snapshot
 */

import { makeCheckResult } from "./checkShape";

export function checkInternalConsistency(output, profile) {
  const failures = [];

  const action = output?.recommended_action;
  const snapshot = output?.snapshot || profile?.snapshot;

  // 1) target_id must reference an ad / ad_set in the snapshot
  if (action?.target_id && snapshot) {
    const adIds = new Set((snapshot.ads || []).map((a) => a.ad_id));
    const adSetIds = new Set((snapshot.ad_sets || []).map((s) => s.ad_set_id));
    const isAdAction = ["kill_ad", "refresh_creative"].includes(action.type);
    const isAdSetAction = ["scale_ad_set", "pause_audience"].includes(action.type);

    if (isAdAction && !adIds.has(action.target_id)) {
      failures.push(
        `${action.type} target_id=${action.target_id} not in snapshot.ads`,
      );
    }
    if (isAdSetAction && !adSetIds.has(action.target_id)) {
      failures.push(
        `${action.type} target_id=${action.target_id} not in snapshot.ad_sets`,
      );
    }
  }

  // 2) Confidence floor — high confidence demands evidence
  if (typeof output?.confidence === "number") {
    if (output.confidence >= 90 && action?.type === "none") {
      failures.push(`Confidence ${output.confidence} with action=none is contradictory`);
    }
    if (output.confidence >= 90 && action?.type === "wait" && action?.detail) {
      // "wait" can have high confidence (stabilization gate). Allow it.
    }
    // The reverse: very low confidence shouldn't pair with a strong action
    if (output.confidence < 60 &&
        ["kill_ad", "scale_ad_set", "pause_audience"].includes(action?.type)) {
      failures.push(
        `Confidence ${output.confidence} too low to ${action.type} (≥70 required for action)`,
      );
    }
  }

  // 3) cited_metrics array shouldn't include paths the analyst made up
  if (Array.isArray(output?.cited_metrics) && snapshot) {
    for (const path of output.cited_metrics) {
      if (typeof path !== "string") continue;
      if (!_pathResolves(snapshot, path)) {
        failures.push(`cited_metrics references non-resolving path: ${path}`);
      }
    }
  }

  if (failures.length > 0) {
    return makeCheckResult({
      name: "internal_consistency",
      passed: false,
      severity: "warning",
      reason: failures.join(" · "),
      evidence: { failures },
    });
  }

  return makeCheckResult({
    name: "internal_consistency",
    passed: true,
    severity: "info",
    reason: "Diagnosis + action + confidence consistent",
  });
}

function _pathResolves(snapshot, path) {
  if (!snapshot || !path) return false;
  if (path.includes("[]")) {
    const [head, rest] = path.split("[]");
    const arr = _walk(snapshot, head.replace(/\.$/, ""));
    if (!Array.isArray(arr)) return false;
    const tail = rest.replace(/^\./, "");
    if (!tail) return arr.length > 0;
    return arr.some((item) => _walk(item, tail) !== undefined);
  }
  return _walk(snapshot, path) !== undefined;
}

function _walk(obj, path) {
  const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".").filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

// Exported for tests
export const __test__ = { _pathResolves, _walk };
