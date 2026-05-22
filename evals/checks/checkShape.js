/**
 * Shared shape for every deterministic check.
 *
 * Each check is a pure function:
 *   (output, profile) => { name, passed, severity, reason, evidence? }
 *
 * - name:     stable check id (snake_case)
 * - passed:   boolean
 * - severity: 'critical' | 'warning' | 'info' — drives report formatting
 * - reason:   one-sentence explanation
 * - evidence: optional structured payload for debugging
 */

export const SEVERITIES = ["critical", "warning", "info"];

export function makeCheckResult({ name, passed, severity = "info", reason, evidence = null }) {
  if (!name) throw new Error("makeCheckResult: name required");
  if (typeof passed !== "boolean") throw new Error("makeCheckResult: passed must be boolean");
  if (!SEVERITIES.includes(severity)) {
    throw new Error(`makeCheckResult: invalid severity ${severity}`);
  }
  return {
    name,
    passed,
    severity,
    reason: String(reason || ""),
    evidence,
  };
}
