/**
 * The pixel's own count of each event per DAY, from every source (ads, organic, direct).
 *
 * The 28-day totals (getPixelEventBreakdown) cannot show a break: a pixel that recorded 447
 * purchases this month and none in the last three days still reads as 447. The /stats edge
 * already returns hourly buckets with a start time, so the day split costs nothing but keeping
 * the dates. With it, "purchases 20, 18, 22, 0, 0, 0 while page views hold" is on the sheet.
 *
 * `end_time` is set to now, so a replayed morning (shifted clock) cannot see later days.
 */

import { createMetaClient } from "@/services/integrations";
import { canonicalEvent } from "@/lib/ads/plan/optimizationEventLabels";

const localDate = (iso, timeZone) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
const addDay = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * Fold /stats hourly buckets into one row per local day, every day from `from` to `to` present.
 * @returns {Array<{ date: string, counts: Record<string, number> }>}
 */
export function dailyFromBuckets(rows, { timeZone = "UTC", from, to }) {
  const byDay = new Map();
  for (let d = from; d <= to; d = addDay(d, 1)) byDay.set(d, {});
  for (const row of rows || []) {
    if (!row?.start_time || !Array.isArray(row.data)) continue;
    const day = byDay.get(localDate(row.start_time, timeZone));
    if (!day) continue;
    for (const e of row.data) {
      const k = canonicalEvent(e?.value);
      if (k) day[k] = (day[k] || 0) + (parseInt(e.count, 10) || 0);
    }
  }
  return [...byDay].map(([date, counts]) => ({ date, counts }));
}

/** @returns {Promise<Array<{ date, counts }>|null>} null when the call fails: unknown, not zero. */
export async function getPixelEventDaily(accessToken, pixelId, { days = 14, timeZone = "UTC" } = {}) {
  if (!accessToken || !pixelId) return null;
  const tz = timeZone || "UTC";
  const now = Date.now();
  const to = localDate(new Date(now).toISOString(), tz);
  const from = addDay(to, -days);
  try {
    const client = createMetaClient(accessToken);
    const rows = [];
    let after = null;
    let pages = 0;
    do {
      const params = { aggregation: "event", start_time: Math.floor((now - (days + 1) * 86400000) / 1000), end_time: Math.floor(now / 1000), limit: 500 };
      if (after) params.after = after;
      const res = await client.request(`/${pixelId}/stats`, { params });
      rows.push(...(res?.data || []));
      after = res?.paging?.next ? res?.paging?.cursors?.after : null;
    } while (after && ++pages < 5);
    return dailyFromBuckets(rows, { timeZone: tz, from, to });
  } catch (err) {
    console.warn("[getPixelEventDaily]", err.message);
    return null;
  }
}
