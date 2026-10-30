/**
 * Who has changed this campaign, and when — read off the plan's own audit log.
 *
 * ⚠️ THIS EXISTS BECAUSE "WHAT CHANGED" AND "WHO CHANGED IT" ARE OPPOSITE STORIES. The commitment's
 * `since_launch` reports that the daily budget went from $50 to $25 and re-derives what that means
 * for the promise. It cannot say whether the owner did that in Ads Manager, did it in Blot's own
 * brief editor, or approved a reduction Blot itself recommended — and a read that says "your budget
 * drifted" about a change Blot asked for reads as Blot not knowing its own account.
 *
 * The audit log already carries the actor on every entry (`by`: user / blot / meta), so this is a
 * summarise, not a new store. Nothing here parses prose: the entry's own `reason` is passed through
 * as written, because `plan_updated` names its changed fields only in that sentence and a parser
 * over it would break the first time the wording moved.
 *
 * ⚠️ IT DELIBERATELY SKIPS WHAT OTHER BLOCKS ALREADY REPORT. `drift_detected` rides on
 * `changed_outside_blot` (with structured from/to labels this could not match), and executed
 * lifecycle moves ride on `actions_taken` WITH their measured outcomes, which is strictly more
 * useful. Reporting either twice would have the read narrate one event as two.
 *
 * Everything else is included by DEFAULT — a new audit action shows up here without anyone
 * remembering to add it, which is the right failure direction for a ledger.
 *
 * Pure.
 */

import { DRIFT_ACTION, DRIFT_BASELINE } from "@/services/analysis/drift/planDrift";
import { MEASURABLE_ACTIONS } from "@/services/analysis/measureActionOutcomes";

/** Reported by a better-shaped block elsewhere in the same prompt. */
const REPORTED_ELSEWHERE = new Set([
  DRIFT_ACTION,            // → changed_outside_blot, with from/to labels
  DRIFT_BASELINE,          // Blot noting what it saw, not a change to the campaign
  ...MEASURABLE_ACTIONS,   // → actions_taken, with a measured outcome
  "living_state_updated",  // Blot's own assessment, not a change to the campaign
  "analysis_run",
]);

/** Plain words for who moved something, since `by` is a code the read should not have to decode. */
const ACTOR = {
  user: "the owner, in Blot",
  meta: "someone in Ads Manager, outside Blot",
  blot: "Blot",
};

const MAX_ENTRIES = 10;
const DEFAULT_DAYS = 45;

/**
 * @param {Array} auditLog - campaign_plans.audit_log
 * @param {{ now?: number, days?: number, limit?: number }} [opts]
 * @returns {Array<{ days_ago, by, who, action, what }>} newest first; empty when nothing to say
 */
export function planChangeLedger(auditLog, { now = Date.now(), days = DEFAULT_DAYS, limit = MAX_ENTRIES } = {}) {
  const cutoff = now - days * 86400000;
  return (Array.isArray(auditLog) ? auditLog : [])
    .filter((e) => e && e.action && !REPORTED_ELSEWHERE.has(e.action))
    .map((e) => {
      const at = e.timestamp ? new Date(e.timestamp).getTime() : NaN;
      return Number.isNaN(at) ? null : { e, at };
    })
    .filter((x) => x && x.at >= cutoff)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map(({ e, at }) => ({
      days_ago: Math.max(0, Math.floor((now - at) / 86400000)),
      by: e.by || null,
      // ⚠️ AN UNKNOWN ACTOR IS NOT BLOT. Defaulting to "Blot" would have it claim changes it
      // never made, which is the one attribution error that costs the owner's trust outright.
      who: ACTOR[e.by] || "not recorded",
      action: e.action,
      // As written by whoever logged it. `plan_updated` carries its field list in here.
      what: typeof e.reason === "string" && e.reason.trim() ? e.reason.trim() : null,
    }));
}
