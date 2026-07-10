/**
 * checkSyncHealth — the systemic backstop that catches a STALLED sync pipeline.
 *
 * Everything downstream (the P8 watch monitor, Analyze, the living plan) is only
 * as trustworthy as the daily sync-metrics run feeding it. If that silently stops
 * — the Vercel cron didn't fire, a deploy broke the pipeline — no per-campaign
 * trigger catches it cleanly.
 *
 * The trustworthy signal is whether the sync JOB ran, not whether new ad data
 * arrived. sync-metrics writes a cron_metrics row every run, so its freshest
 * run_date is a true heartbeat: if it goes old, the cron itself stopped. We do NOT
 * page on stale METRIC data alone — Meta writes no row for a zero-spend day, so an
 * idle account (no live campaigns) legitimately has old data while the pipeline is
 * perfectly healthy. Judging staleness by max(metric date) there cries wolf.
 *
 * freshestDate is still returned, but only as information (when ad delivery last
 * happened), never as the alarm. This is the read-side complement to the heartbeat
 * (which catches "the monitor never ran").
 *
 * Cheap: two indexed max reads, no per-user fan-out.
 *
 * @param {Object} adminClient - service-role supabase client
 * @param {{ now?: Date, staleDays?: number }} [opts]
 * @returns {Promise<{ lastRunDate: string|null, runAgeDays: number|null, stale: boolean, freshestDate: string|null, dataAgeDays: number|null }>}
 */
export async function checkSyncHealth(adminClient, { now = new Date(), staleDays = 2 } = {}) {
  const [runRes, dataRes] = await Promise.all([
    adminClient.from("cron_metrics").select("run_date").order("run_date", { ascending: false }).limit(1).maybeSingle(),
    adminClient.from("campaign_metrics_daily").select("date").order("date", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const lastRunDate = runRes.error ? null : runRes.data?.run_date || null;
  const freshestDate = dataRes.error ? null : dataRes.data?.date || null;

  // No cron_metrics baseline (brand-new deploy, sync has never run) is NOT
  // staleness — there's nothing to be stale against. Don't page.
  const runAgeDays = ageInDays(lastRunDate, now);
  const dataAgeDays = ageInDays(freshestDate, now);
  const stale = runAgeDays != null && runAgeDays > staleDays;

  return { lastRunDate, runAgeDays, stale, freshestDate, dataAgeDays };
}

function ageInDays(ymd, now) {
  if (!ymd) return null;
  const ms = new Date(`${ymd}T00:00:00Z`).getTime();
  return Math.floor((now.getTime() - ms) / 86400000);
}
