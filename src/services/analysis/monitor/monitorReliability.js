/**
 * monitorReliability — the dead-man's-switch + ops alerting for the daily monitor (P8).
 *
 * A cron that self-reports failure can't report TOTAL failure: if it never runs,
 * nothing sends the alert. So the real safety net is EXTERNAL — the sweep pings a
 * heartbeat URL (healthchecks.io-style) on success; if the ping stops arriving,
 * the external service alerts the team. No DB, no schema, just an env var.
 *
 * alertOps posts to an ops webhook on a sweep failure or a degraded run. Both are
 * best-effort and no-op (with a console record) when their env var is unset, so
 * local/dev and unconfigured deploys never break — they just don't page anyone.
 */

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
 * Always leaves a console record even when no webhook is configured, so the signal
 * is never fully lost.
 *
 * @param {string} message
 * @param {{ context?: Object|null }} [opts]
 */
export async function alertOps(message, { context = null } = {}) {
  const url = process.env.OPS_WEBHOOK_URL;
  if (!url) {
    console.warn(`[monitor] OPS ALERT (no OPS_WEBHOOK_URL): ${message}`);
    return { alerted: false, reason: "unconfigured" };
  }
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: `[Blot monitor] ${message}`, context }),
    });
    return { alerted: true };
  } catch (err) {
    console.warn("[monitor] ops alert failed:", err.message);
    return { alerted: false, reason: "fetch_error" };
  }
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
