/**
 * monitorReliability — the dead-man's-switch + ops alerting for the daily monitor (P8).
 *
 * A cron that self-reports failure can't report TOTAL failure: if it never runs,
 * nothing sends the alert. Two complementary catches for that:
 *   1. The admin System Health page (/admin/health) shows the freshest synced date
 *      and the last cron run — a human glance catches "nothing ran since Tuesday".
 *   2. checkSyncHealth() runs INSIDE the daily monitor sweep and emails the team
 *      when account-wide data goes stale (the pipeline stalled for everyone).
 * An optional external MONITOR_HEARTBEAT_URL still covers the rarest case (Vercel
 * stopped invoking crons entirely) but is no longer required.
 *
 * alertOps EMAILS team@blot.dev on a sweep failure or a degraded run (and also
 * POSTs to OPS_WEBHOOK_URL if one is set, for a Slack/Discord mirror). Best-effort
 * and always leaves a console record, so an unconfigured deploy never breaks —
 * worst case the signal lives in the logs.
 */
import { sendOpsAlertEmail } from "@/services/email/resend";
import { logEvent } from "@/lib/utils/eventLog";

/**
 * Ping the external heartbeat. Healthchecks-style: the base URL means "alive";
 * base + "/fail" means "ran but failed". A missing ping (cron never ran) is what
 * the external monitor actually alerts on.
 *
 * @param {{ ok?: boolean, summary?: Object|null }} [opts]
 */
export async function pingHeartbeat({ ok = true, summary = null } = {}) {
  const base = process.env.MONITOR_HEARTBEAT_URL;
  if (!base) return { pinged: false, reason: "unconfigured" };
  const url = ok ? base : `${base.replace(/\/$/, "")}/fail`;
  try {
    await fetch(url, {
      method: "POST",
      headers: summary ? { "content-type": "application/json" } : undefined,
      body: summary ? JSON.stringify(summary) : undefined,
    });
    return { pinged: true, ok };
  } catch (err) {
    console.warn("[monitor] heartbeat ping failed:", err.message);
    return { pinged: false, reason: "fetch_error" };
  }
}

/**
 * Page the team about a sweep-level problem (total failure or a degraded run).
 * Primary channel is email to team@blot.dev; OPS_WEBHOOK_URL is an optional
 * Slack/Discord mirror. Always leaves a console record so the signal is never
 * fully lost, even with neither configured.
 *
 * @param {string} message
 * @param {{ context?: Object|null, source?: string }} [opts]
 */
export async function alertOps(message, { context = null, source = "monitor" } = {}) {
  console.warn(`[${source}] OPS ALERT: ${message}`);

  // Persist to the application event log so the admin Logs view shows every ops
  // alert alongside the rest of what the app logs. Never throws (best-effort).
  await logEvent({ level: "error", source, eventType: "ops.alert", message, context });

  // Primary: email the team. Best-effort — a mail failure must never break the sweep.
  const emailed = await sendOpsAlertEmail({ message, context, source })
    .then((r) => r?.success === true)
    .catch((err) => {
      console.warn(`[${source}] ops alert email failed:`, err.message);
      return false;
    });

  // Optional mirror to a chat webhook if one is configured.
  const url = process.env.OPS_WEBHOOK_URL;
  if (url) {
    try {
      await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: `[Blot ${source}] ${message}`, context }),
      });
    } catch (err) {
      console.warn(`[${source}] ops webhook mirror failed:`, err.message);
    }
  }

  return { alerted: emailed || !!url, emailed };
}

/**
 * Should this run page the team as DEGRADED? A handful of per-plan errors is
 * normal; a large share failing means something systemic. Threshold: at least 3
 * errors AND a quarter or more of what we tried.
 */
export function isDegradedRun({ processed = 0, errorCount = 0 }) {
  if (errorCount < 3) return false;
  return errorCount >= Math.max(3, Math.ceil(processed * 0.25));
}
