/**
 * Layer 3 — Deterministic guardrails on the analyst LLM output.
 *
 * Verifies the LLM didn't:
 *   - cite a metric path that doesn't resolve in the snapshot
 *   - target an ad_id or ad_set_id that doesn't exist
 *   - emit a confidence outside 0-100 (schema already enforces, but
 *     we additionally clamp here)
 *   - recommend an action that contradicts pass 0a halt (critical
 *     issues should yield review_setup / wait / none)
 *
 * Two-tier outcome:
 *   - Valid: returns the (possibly rewritten) output + meta.surfaced
 *     telling the caller whether to surface to the user.
 *   - Invalid: returns a "review_setup" fallback with low confidence,
 *     surfaced=false. Caller logs + still writes ad_outcomes with
 *     verdict='inconclusive'.
 *
 * Confidence threshold for surfacing: 90+. Below that the analyzer
 * still logs internally but doesn't notify the user (per Phase 7 plan).
 */

import { readPath } from "./analysisPasses/passShape";

export const SURFACE_CONFIDENCE_FLOOR = 90;

const ACTION_REQUIRES_AD_ID = new Set(["kill_ad", "refresh_creative"]);
const ACTION_REQUIRES_AD_SET_ID = new Set(["scale_ad_set", "pause_audience"]);

/**
 * @param {Object} analystOutput - from runAnalystLlm
 * @param {Object} snapshot - the same snapshot the analyst received
 * @param {Object[]} passResults - the same pass results the analyst received
 * @returns {{
 *   valid: boolean,
 *   reasons: string[],
 *   output: Object,                  // possibly rewritten
 *   surfaced: boolean,               // true → notification should be created
 *   confidence: number,              // clamped 0-100
 * }}
 */
export function validateAnalystOutput(analystOutput, { snapshot, passResults = [] }) {
  if (!analystOutput || analystOutput.declined) {
    return {
      valid: false,
      reasons: [analystOutput?.decline_reason || "analyst declined"],
      output: _safeFallback(analystOutput?.decline_reason || "analyst declined"),
      surfaced: false,
      confidence: 0,
    };
  }

  const reasons = [];
  let output = { ...analystOutput };

  // Clamp confidence to 0-100 in case the model returns out-of-bounds.
  const confidenceRaw = Number(output.confidence);
  const confidence = Number.isFinite(confidenceRaw)
    ? Math.max(0, Math.min(100, Math.round(confidenceRaw)))
    : 0;
  output.confidence = confidence;

  // ── cited_metrics validation
  const adIds = new Set((snapshot?.ads || []).map((a) => a.ad_id));
  const adSetIds = new Set((snapshot?.ad_sets || []).map((s) => s.ad_set_id));

  const validCitations = [];
  const invalidCitations = [];
  for (const path of output.cited_metrics || []) {
    if (_resolvesInSnapshot(snapshot, path)) {
      validCitations.push(path);
    } else {
      invalidCitations.push(path);
    }
  }
  if (invalidCitations.length > 0) {
    reasons.push(`Cited unknown metric paths: ${invalidCitations.join(", ")}`);
  }
  output.cited_metrics = validCitations;

  // ── target_id validation (for actions that require one)
  const action = output.recommended_action || {};
  if (ACTION_REQUIRES_AD_ID.has(action.type)) {
    if (!action.target_id || !adIds.has(action.target_id)) {
      reasons.push(
        `Action ${action.type} requires a real ad_id from snapshot.ads; got ${action.target_id || "null"}`,
      );
    }
  }
  if (ACTION_REQUIRES_AD_SET_ID.has(action.type)) {
    if (!action.target_id || !adSetIds.has(action.target_id)) {
      reasons.push(
        `Action ${action.type} requires a real ad_set_id from snapshot.ad_sets; got ${action.target_id || "null"}`,
      );
    }
  }

  // ── Cross-check against pass 0a halt (critical signals)
  const pass0a = passResults.find((r) => r.pass_name === "pass0a_critical_signals");
  if (pass0a?.halt_downstream && !["review_setup", "wait", "none"].includes(action.type)) {
    reasons.push(
      "Pass 0a critical halt active — recommended_action must be review_setup/wait/none, not " + action.type,
    );
    // Rewrite to a safe action rather than rejecting the whole output.
    output.recommended_action = {
      type: "review_setup",
      target_id: null,
      detail: "Critical account/campaign signal detected. Resolve before any further action.",
    };
  }

  const valid = reasons.length === 0;
  const surfaced = valid && confidence >= SURFACE_CONFIDENCE_FLOOR;

  return {
    valid,
    reasons,
    output,
    surfaced,
    confidence,
  };
}

/**
 * Does `path` resolve to a non-undefined value in the snapshot?
 * Wildcard handling: paths like "ads[].hook_rate" resolve true when
 * ANY ad has that field present.
 */
function _resolvesInSnapshot(snapshot, path) {
  if (!snapshot || !path) return false;

  if (path.includes("[]")) {
    // Wildcard array path — split, walk, check at least one resolves
    const [head, rest] = path.split("[]");
    const arr = readPath(snapshot, head.replace(/\.$/, ""));
    if (!Array.isArray(arr)) return false;
    const tail = rest.replace(/^\./, "");
    if (!tail) return arr.length > 0;
    return arr.some((item) => readPath(item, tail) !== undefined);
  }

  return readPath(snapshot, path) !== undefined;
}

function _safeFallback(reason) {
  return {
    diagnosis: "Analyzer couldn't produce a confident reading.",
    recommended_action: {
      type: "review_setup",
      target_id: null,
      detail: reason || "No diagnosis available. Try again after the next data sync.",
    },
    confidence: 0,
    reasoning: reason,
    cited_metrics: [],
  };
}

// Exported for tests
export const __test__ = {
  _resolvesInSnapshot,
  _safeFallback,
  SURFACE_CONFIDENCE_FLOOR,
};
