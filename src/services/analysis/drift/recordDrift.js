/**
 * Write down what changed in Ads Manager, and hand it back for the analysis to read.
 *
 * ⚠️ THE ENTRY IS BOTH THE NOTICE AND THE MEMORY. It shows in the change history as
 * "Ads Manager", and it is also what `lastObservedValue` reads on the next run to
 * decide whether the same change is still news. Dropping the `field` or the `to` would
 * leave the history looking right and silently break the ledger, so both are written
 * even though only the prose is displayed.
 *
 * Best-effort. A campaign's report must never fail because a note about it could not
 * be filed.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { DRIFT_ACTION, DRIFT_BASELINE } from "./planDrift";

/**
 * @param {object} adminClient
 * @param {{id: string, audit_log?: Array}|null} planRow - mutated so the ledger stays
 *   correct within this run, which matters when one analysis records two changes
 * @param {Array} drifts - from detectDrift
 * @returns {Promise<{ recorded: number }>}
 */
export async function recordDrift(adminClient, planRow, drifts) {
  if (!planRow?.id || !drifts?.length) return { recorded: 0 };

  let recorded = 0;
  for (const d of drifts) {
    // A baseline is Blot noting what it saw (a first sighting, or its own change): silent, and
    // by Blot. Only a drift is a change someone made in Ads Manager.
    const baseline = d.kind === "baseline";
    const entry = {
      action: baseline ? DRIFT_BASELINE : DRIFT_ACTION,
      by: baseline ? "blot" : "meta",
      trigger: "meta_drift",
      action_type: "observed",
      field: d.field,
      entity_type: d.entityType,
      entity_id: d.entityId,
      // Stored because an id names nothing to a reader, and because the name AT THE
      // TIME is the one the owner remembers even if the ad set is renamed later.
      entity_name: d.entityName || null,
      from: d.from,
      to: d.to,
      ...(d.reason ? { reason: d.reason } : {}),
    };
    try {
      await appendAuditEntry(adminClient, planRow.id, entry);
    } catch (err) {
      console.warn("[recordDrift] append failed:", err?.message);
      continue;
    }
    // Keep the in-memory log in step, so a second field read in the same run sees
    // what the first one just wrote.
    if (!Array.isArray(planRow.audit_log)) planRow.audit_log = [];
    planRow.audit_log.push({ timestamp: new Date().toISOString(), ...entry });
    recorded += 1;
  }
  return { recorded };
}
