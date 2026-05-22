/**
 * Shared shape for every analyzer pass output.
 *
 * Every pass — pass0a through pass8 — implements:
 *   async function passN({ snapshot, plan, thresholds, brandContext }) {
 *     return makePassResult({ ... });
 *   }
 *
 * Result envelope:
 *   pass_name:        canonical id, e.g. 'pass2_signal_quality'
 *   status:           'healthy' | 'flagged' | 'halt'
 *   findings:         array of { severity, detail, evidence, target_id? }
 *   halt_downstream:  true → orchestrator stops running later passes
 *   metric_paths:     snapshot paths the pass read; used by Layer 3
 *                     guardrails to validate the LLM analyst's citations.
 *
 * Keep the envelope tiny + JSON-serializable — the orchestrator
 * marshals every pass result into the LLM context, and big payloads
 * inflate token cost fast.
 */

export const SEVERITIES = ["info", "watch", "warning", "critical"];

export const PASS_STATUSES = ["healthy", "flagged", "halt"];

/**
 * @typedef {Object} PassResult
 * @property {string} pass_name
 * @property {'healthy'|'flagged'|'halt'} status
 * @property {Array<{ severity: string, detail: string, evidence?: Object, target_id?: string }>} findings
 * @property {boolean} halt_downstream
 * @property {string[]} [metric_paths] - dotted paths into snapshot the pass read
 */

/**
 * Build a normalized pass result envelope. Stable across passes so the
 * orchestrator + LLM context loader can assume the shape.
 */
export function makePassResult({
  pass_name,
  status = "healthy",
  findings = [],
  halt_downstream = false,
  metric_paths = [],
}) {
  if (!pass_name || typeof pass_name !== "string") {
    throw new Error("makePassResult: pass_name required");
  }
  if (!PASS_STATUSES.includes(status)) {
    throw new Error(`makePassResult: invalid status '${status}'`);
  }
  return {
    pass_name,
    status,
    findings: (findings || []).map(_normalizeFinding),
    halt_downstream: !!halt_downstream,
    metric_paths: Array.isArray(metric_paths) ? [...metric_paths] : [],
  };
}

function _normalizeFinding(f) {
  return {
    severity: SEVERITIES.includes(f?.severity) ? f.severity : "info",
    detail: String(f?.detail || ""),
    evidence: f?.evidence || null,
    target_id: f?.target_id || null,
  };
}

/**
 * Read a dotted path from the snapshot. Returns undefined for missing
 * paths so passes can use truthy guards.
 *
 *   readPath(snap, 'campaign.cpa_cents') → 1234
 *   readPath(snap, 'ads[2].hook_rate')   → 0.18  (numeric index)
 */
export function readPath(obj, path) {
  if (!obj || !path) return undefined;
  const parts = path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}
