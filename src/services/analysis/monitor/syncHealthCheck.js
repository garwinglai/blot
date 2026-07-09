/**
 * checkSyncHealth — the systemic backstop that catches a STALLED sync pipeline.
 *
 * Everything downstream (the P8 watch monitor, Analyze, the living plan) is only
 * as trustworthy as the daily sync-metrics run feeding it. If that silently stops
 * — the Vercel cron didn't fire, Meta's API is down, a deploy broke the
 * pipeline — no per-campaign trigger catches it cleanly: data_age per campaign
 * conflates "sync stopped" with "campaign stopped delivering" (Meta writes no row
 * for a zero-spend day), so a per-user staleness alarm would double-fire with the
 * dormant trigger and cry wolf.
 *
 * The trustworthy signal is ACCOUNT-WIDE: the freshest metrics row across EVERY
 * user. Under a healthy daily sync that's ~1 day old (yesterday's data). If it
 * goes stale, the pipeline itself has stalled for everyone — a systemic failure
 * the team should be paged about, not a user notification. This is the read-side
 * complement to the heartbeat (which catches "the monitor never ran").
 *
 * Cheap: one indexed max-date read, no per-user fan-out.
 *
 * @param {Object} adminClient - service-role supabase client
 * @param {{ now?: Date, staleDays?: number }} [opts]
 * @returns {Promise<{ freshestDate: string|null, ageDays: number|null, stale: boolean }>}
 */
export async function checkSyncHealth(adminClient, { now = new Date(), staleDays = 2 } = {}) {
  const { data, error } = await adminClient
    .from("campaign_metrics_daily")
    .select("date")
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();

  // A query error or a genuinely empty table (brand-new deploy, no synced data
  // yet) is NOT staleness — there's no baseline to be stale against. Don't page.
  if (error || !data?.date) return { freshestDate: null, ageDays: null, stale: false };

  const freshestMs = new Date(`${data.date}T00:00:00Z`).getTime();
  const ageDays = Math.floor((now.getTime() - freshestMs) / 86400000);
  return { freshestDate: data.date, ageDays, stale: ageDays > staleDays };
}
