/**
 * Cron heartbeat — one row per finished cron run, so "are the scheduled jobs alive?"
 * is a single query instead of forensics.
 *
 * The problem this solves: only sync-metrics kept any record of itself (cron_metrics,
 * and even that is capacity telemetry, not a heartbeat). Every other cron was judged by
 * its side effects — and most of them legitimately have NOTHING to do when no campaign
 * is live. So "ran fine, nothing to do" and "has been dead for a week" produced the
 * identical empty table. That ambiguity is the bug: it is exactly the kind of silent
 * failure you only discover after it has cost you something.
 *
 * A heartbeat inverts it. Presence says the job ran and what it did; ABSENCE is the
 * alarm. An idle run is still a heartbeat (`idle: true`), which is the whole point —
 * doing nothing on purpose is a healthy outcome and now looks different from silence.
 *
 * Rides `event_logs` (existing table, existing logEvent helper, no schema change), so
 * these also show up in the admin Logs explorer for free.
 */

import { logEvent } from "@/lib/utils/eventLog";

export const CRON_EVENT_TYPE = "cron.run";
export const CRON_SOURCE = "cron";

// Keep a month of heartbeats. Long enough to see a weekly job's pattern (4-5 runs) and
// to answer "when did this break?", short enough that the highest-frequency cron
// (every 15 minutes, ~2,900 rows/month) can never grow into a real table.
export const HEARTBEAT_RETENTION_DAYS = 30;

// Enough error text to recognize a failure without turning a log row into a payload.
const MAX_ERROR_SAMPLES = 3;

/** "22.1s" / "840ms" — readable at a glance in the log list. */
function humanDuration(ms) {
  if (!Number.isFinite(ms)) return "unknown";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** Normalize whatever the caller collected into short strings. */
function errorSamples(errors) {
  return (Array.isArray(errors) ? errors : [])
    .slice(0, MAX_ERROR_SAMPLES)
    .map((e) => {
      if (typeof e === "string") return e.slice(0, 200);
      const msg = e?.error || e?.reason || e?.message || "unknown error";
      return String(msg).slice(0, 200);
    });
}

/**
 * Record that a cron finished. Fire-and-forget by construction (logEvent swallows its
 * own failures) — a heartbeat must never be the reason a cron fails.
 *
 * @param {object} args
 * @param {string} args.name        - the cron's route name, e.g. "sync-metrics"
 * @param {number} args.startedAt   - Date.now() captured at the top of the handler
 * @param {boolean} [args.ok]       - did the run complete its job
 * @param {number|null} [args.processed] - units of work handled (users, campaigns, lists)
 * @param {boolean} [args.idle]     - ran correctly but had nothing to do
 * @param {Array} [args.errors]     - per-item failures the run collected and continued past
 * @param {object|null} [args.details] - a few extra counters worth keeping, small values only
 */
export async function recordCronRun({ name, startedAt, ok = true, processed = null, idle = false, errors = [], details = null }) {
  const durationMs = Number.isFinite(startedAt) ? Date.now() - startedAt : null;
  const samples = errorSamples(errors);
  const errorCount = Array.isArray(errors) ? errors.length : 0;

  // A run that finished but hit per-item errors is a WARN, not an error: it did its job
  // for everyone else. Only a run that could not do its job at all is an error.
  const level = !ok ? "error" : errorCount ? "warn" : "info";

  const state = !ok ? "failed" : idle ? "idle (nothing to do)" : "ok";
  const bits = [`${name} ${state} in ${humanDuration(durationMs)}`];
  if (processed != null) bits.push(`${processed} processed`);
  if (errorCount) bits.push(`${errorCount} error${errorCount === 1 ? "" : "s"}`);

  await logEvent({
    level,
    source: CRON_SOURCE,
    eventType: CRON_EVENT_TYPE,
    message: bits.join(", "),
    context: {
      cron: name,
      ok,
      idle,
      duration_ms: durationMs,
      processed,
      error_count: errorCount,
      ...(samples.length ? { errors: samples } : {}),
      ...(details && typeof details === "object" ? details : {}),
    },
  });
}

/**
 * Drop heartbeats past the retention window. Cheap (one indexed DELETE) and called from
 * exactly ONE daily cron rather than every run, so the write path stays a single insert.
 * Best-effort: pruning is housekeeping and must never fail a cron.
 *
 * @returns {Promise<boolean>} true when the delete was issued without error
 */
export async function pruneCronHeartbeats(adminClient) {
  if (!adminClient) return false;
  try {
    const cutoff = new Date(Date.now() - HEARTBEAT_RETENTION_DAYS * 86400000).toISOString();
    const { error } = await adminClient
      .from("event_logs")
      .delete()
      .eq("event_type", CRON_EVENT_TYPE)
      .lt("created_at", cutoff);
    if (error) {
      console.warn("[cronHeartbeat] prune failed:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[cronHeartbeat] prune threw:", err.message);
    return false;
  }
}
