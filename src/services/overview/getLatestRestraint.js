/**
 * Pull the most recent restraint entry from a plan's audit_log,
 * bounded to the last 24h so stale gates don't keep flashing.
 *
 * Returns null when no recent restraint exists.
 */
const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

export function getLatestRestraint(planAuditLog) {
  if (!Array.isArray(planAuditLog) || planAuditLog.length === 0) return null;

  const cutoff = Date.now() - RECENT_WINDOW_MS;
  const recentRestraints = planAuditLog
    .filter((e) => e?.action === "restraint" && e?.timestamp && Date.parse(e.timestamp) >= cutoff)
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  return recentRestraints[0] || null;
}
