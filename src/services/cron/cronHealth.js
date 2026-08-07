/**
 * Read the cron heartbeats back into a per-job status the admin health page renders.
 *
 * The rule this encodes: ABSENCE is the alarm. A job that ran and had nothing to do is
 * healthy and says so; a job that has gone quiet past its cadence is the thing worth
 * looking at. Before heartbeats those two were indistinguishable, which is why the
 * "Scheduled jobs" list could only ever be a static reminder of what SHOULD be running.
 *
 * Deliberately conservative about crying wolf: a job with no heartbeat AT ALL is
 * "unknown", not "late". On the first deploy after this shipped, every job is silent
 * until its next tick, and a wall of false red would train the team to ignore the page.
 */

import { CRON_SCHEDULE } from "./schedule";
import { CRON_EVENT_TYPE } from "./heartbeat";

const MS_MINUTE = 60000;

// How much history to read. 35 days covers the monthly job's grace window, so every
// job in the schedule can produce a real verdict from one query.
const LOOKBACK_DAYS = 35;

/**
 * Grade one job from its most recent heartbeat.
 * @returns {"ok"|"late"|"failing"|"unknown"}
 */
export function gradeCron({ lastRun, graceMinutes, now = Date.now() }) {
  if (!lastRun) return "unknown"; // never seen — not the same as broken
  const ageMs = now - Date.parse(lastRun.at);
  if (Number.isNaN(ageMs)) return "unknown";
  // A late job outranks a failed one: if it stopped running entirely, that is the
  // headline, and the last recorded failure is probably why.
  if (ageMs > graceMinutes * MS_MINUTE) return "late";
  if (lastRun.level === "error") return "failing";
  return "ok";
}

/** Plain-language line under each job — what actually happened on its last run. */
export function describeRun({ status, lastRun, runs, errorRuns }) {
  if (status === "unknown") return "No run recorded yet";
  if (status === "late") return `Silent since its last run — expected another by now`;
  if (status === "failing") return lastRun.message || "Last run failed";
  const parts = [];
  if (lastRun.idle) parts.push("ran, nothing to do");
  else if (lastRun.processed != null) parts.push(`${lastRun.processed} processed`);
  else parts.push("ran");
  if (runs > 1) parts.push(`${runs} runs`);
  if (errorRuns > 0) parts.push(`${errorRuns} with errors`);
  return parts.join(" · ");
}

/**
 * Per-job health for every cron in the schedule, newest heartbeat first.
 *
 * @param {object} adminClient - service-role Supabase client
 * @param {number} [now]
 * @returns {Promise<{ jobs: object[], healthy: number, total: number, problems: number }>}
 */
export async function fetchCronHealth(adminClient, now = Date.now()) {
  let rows = [];
  try {
    const since = new Date(now - LOOKBACK_DAYS * 86400000).toISOString();
    const { data, error } = await adminClient
      .from("event_logs")
      .select("created_at, level, message, context")
      .eq("event_type", CRON_EVENT_TYPE)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(2000);
    if (error) throw new Error(error.message);
    rows = data || [];
  } catch (err) {
    // The health page must still render. Every job reads "unknown" rather than the
    // page 500ing, which would itself look like an outage.
    console.error("[cronHealth] read failed:", err.message);
  }

  // Bucket by job. Rows arrive newest-first, so the first one per job is its last run.
  const byCron = new Map();
  for (const r of rows) {
    const name = r.context?.cron;
    if (!name) continue;
    if (!byCron.has(name)) byCron.set(name, []);
    byCron.get(name).push(r);
  }

  const jobs = CRON_SCHEDULE.map((def) => {
    const history = byCron.get(def.path) || [];
    const newest = history[0] || null;
    const lastRun = newest
      ? {
          at: newest.created_at,
          level: newest.level,
          message: newest.message,
          idle: !!newest.context?.idle,
          processed: newest.context?.processed ?? null,
        }
      : null;

    const status = gradeCron({ lastRun, graceMinutes: def.graceMinutes, now });
    // Last 24h of activity — the useful window for a frequent job, and harmless for a
    // weekly one (it just reads 0 runs while its status stays ok from the last real run).
    const dayAgo = now - 86400000;
    const recent = history.filter((r) => Date.parse(r.created_at) >= dayAgo);

    return {
      ...def,
      status,
      lastRunAt: lastRun?.at || null,
      minutesAgo: lastRun ? Math.round((now - Date.parse(lastRun.at)) / MS_MINUTE) : null,
      runs24h: recent.length,
      detail: describeRun({
        status,
        lastRun,
        runs: recent.length,
        errorRuns: recent.filter((r) => r.level !== "info").length,
      }),
    };
  });

  return {
    jobs,
    total: jobs.length,
    healthy: jobs.filter((j) => j.status === "ok").length,
    problems: jobs.filter((j) => j.status === "late" || j.status === "failing").length,
  };
}
