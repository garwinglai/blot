/**
 * Fetch Meta insights for a single user and return DB-ready rows.
 * Parallelizes the insight calls via Promise.allSettled and pulls campaign,
 * ad-set, AND ad level as daily rows (Blot decides at every grain, so it must
 * remember at every grain).
 * Window is gap-aware (resolveSyncWindow): first run backfills 30 days; a normal
 * run re-pulls a trailing attribution window so late-attributed conversions
 * refresh and a MISSED day fills instead of leaving a permanent hole.
 */

import {
  getDailyInsights,
  getInsightsByAge,
  getInsightsByGender,
  getInsightsByPlacement,
  getInsightsByDevice,
  getInsightsByCountry,
  getInsightsByRegion,
} from "@/services/meta/insights";
import {
  transformCoreRow, transformBreakdownRow, transformFunnelRow,
  dedupeRowsByKey, ledgerRowKey, breakdownRowKey,
} from "./transformMetrics";

const MS_DAY = 86400000;
// Page size for every insights call. getInsightsWithBreakdowns pages past this;
// the value just keeps the page count (and round trips) low.
const INSIGHT_PAGE_LIMIT = 1000;
const isoDay = (d) => d.toISOString().slice(0, 10);
const BACKFILL_CAP_DAYS = 30;
// Meta attributes conversions on a trailing window (account default is 7-day
// click / 1-day view) and revises the most recent days upward as late conversions
// land. Re-pull at least this many trailing days every run so those days overwrite
// the under-counted rows they were first written as — otherwise days 2-7 of the
// attribution tail are stored once, too low, and never corrected. Any outcome
// judgment (e.g. did a scale help) reads these rows, so the window has to be wide
// enough to let them settle.
const ATTRIBUTION_SETTLE_DAYS = 7;

/**
 * Resolve the Meta insights window from the last date already synced for a user.
 * Pure + testable — no DB, no Meta call.
 *
 *  - No prior data → first run, pull the last 30 days (datePreset).
 *  - Prior data → re-pull the trailing attribution window (or further back if a
 *    missed run left an older gap), through yesterday. Re-pulling the trailing
 *    window catches conversions Meta attributes late; an older gap (a missed/failed
 *    cron run) backfills instead of becoming a permanent hole. Floored at 30 days
 *    so a long outage can't pull years of history in one shot.
 *
 * @param {string|null} lastSyncedDate - YYYY-MM-DD of the freshest synced row, or null
 * @param {Date} [now]
 * @returns {{ datePreset?: string, timeRange?: { since: string, until: string }, firstRun: boolean }}
 */
export function resolveSyncWindow(lastSyncedDate, now = new Date()) {
  if (!lastSyncedDate) return { datePreset: "last_30d", firstRun: true };
  const until = isoDay(new Date(now.getTime() - MS_DAY)); // yesterday
  const settleStart = isoDay(new Date(now.getTime() - ATTRIBUTION_SETTLE_DAYS * MS_DAY));
  const capStart = isoDay(new Date(now.getTime() - BACKFILL_CAP_DAYS * MS_DAY));
  // Start from the earlier of the trailing settle window and the last synced day,
  // so we always re-pull the attribution tail and still backfill any older gap.
  let since = lastSyncedDate < settleStart ? lastSyncedDate : settleStart;
  if (since < capStart) since = capStart; // floor a long outage at the 30-day cap
  return { timeRange: { since, until }, firstRun: false };
}

/**
 * @param {string} accessToken
 * @param {string} adAccountId
 * @param {string} userId
 * @param {{ datePreset?: string, timeRange?: {since,until} }} [window] - from resolveSyncWindow
 * @returns {Promise<{ coreRows: object[], breakdownRows: object[], funnelRows: object[] }>}
 */
export async function syncMetaMetrics(accessToken, adAccountId, userId, window = { datePreset: "last_30d" }) {
  const opts = window?.timeRange
    ? { timeRange: window.timeRange }
    : { datePreset: window?.datePreset || "last_30d" };

  // `limit` clears the largest realistic account in as few pages as possible;
  // getInsightsWithBreakdowns follows Meta's cursor from there. Without it Meta
  // defaults to 25 rows, and since insights come back date-ascending a truncated
  // read drops the NEWEST days — which reads downstream as "stopped delivering".
  //
  // The breakdown calls carry level + timeIncrement for the same reason the core
  // calls do: transformBreakdownRow files every row as entity_type "campaign", so
  // it needs campaign_id (only returned at campaign level) and a real per-day date
  // (without time_increment Meta returns ONE aggregate row for the whole window,
  // which would then be stamped onto a single day).
  const pageOpts = { ...opts, limit: INSIGHT_PAGE_LIMIT };
  const breakdownOpts = { ...pageOpts, level: "campaign", timeIncrement: 1 };

  const [campaigns, adsets, ads, ages, genders, placements, devices] = await Promise.allSettled([
    getDailyInsights(accessToken, adAccountId, { ...pageOpts, level: "campaign" }),
    getDailyInsights(accessToken, adAccountId, { ...pageOpts, level: "adset" }),
    getDailyInsights(accessToken, adAccountId, { ...pageOpts, level: "ad" }),
    // Age and gender are fetched SEPARATELY, not as one age+gender grid. The table
    // stores one value per breakdown_type, so a grid row filed under "age" collapses
    // every gender in that bucket onto one key and loses their spend. Two calls let
    // Meta do the summing.
    getInsightsByAge(accessToken, adAccountId, breakdownOpts),
    getInsightsByGender(accessToken, adAccountId, breakdownOpts),
    getInsightsByPlacement(accessToken, adAccountId, breakdownOpts),
    getInsightsByDevice(accessToken, adAccountId, breakdownOpts),
  ]);

  const coreRows = [];
  const breakdownRows = [];
  const funnelRows = [];

  // Campaign-level core rows
  if (campaigns.status === "fulfilled") {
    for (const row of campaigns.value.data || []) {
      coreRows.push(transformCoreRow(row, userId, "campaign"));
    }
  }

  // Ad-set-level core rows — the grain most kill/scale/targeting decisions act on,
  // so it needs its own persisted daily series, not just a live snapshot.
  if (adsets.status === "fulfilled") {
    for (const row of adsets.value.data || []) {
      coreRows.push(transformCoreRow(row, userId, "adset"));
    }
  }

  // Ad-level core + funnel rows
  if (ads.status === "fulfilled") {
    for (const row of ads.value.data || []) {
      coreRows.push(transformCoreRow(row, userId, "ad"));
      if (row.adId) funnelRows.push(transformFunnelRow(row, userId));
    }
  }

  // Breakdown rows (demographics, placement, device)
  const breakdownMap = [
    { result: ages, types: [{ type: "age" }] },
    { result: genders, types: [{ type: "gender" }] },
    { result: placements, types: [{ type: "placement" }] },
    { result: devices, types: [{ type: "device" }] },
  ];

  for (const { result, types } of breakdownMap) {
    if (result.status !== "fulfilled") continue;
    for (const row of result.value.data || []) {
      for (const { type } of types) {
        const br = transformBreakdownRow(row, userId, "campaign", type);
        if (br) breakdownRows.push(br);
      }
    }
  }

  // Guard both batches before they reach Postgres. A single undated or
  // unidentifiable row would otherwise reject the whole upsert, and the upsert
  // helper only logs — so the good rows would vanish with it.
  const core = dedupeRowsByKey(coreRows, ledgerRowKey);
  const breakdowns = dedupeRowsByKey(breakdownRows, breakdownRowKey);

  return {
    coreRows: core.rows,
    breakdownRows: breakdowns.rows,
    funnelRows,
    dropped: { core: core.dropped.length, breakdowns: breakdowns.dropped.length },
  };
}

/**
 * Live breakdown rows for a SINGLE campaign (placement / age / gender / device), in the same
 * shape as the cron sync (campaign_metrics_breakdowns) — but pulled fresh from Meta and RETURNED,
 * not written. The on-demand report analyzer uses this so placement/segment analysis works without
 * the daily cron (not live yet). Mirrors the breakdown logic in syncMetaMetrics, scoped to one
 * campaign and one window. Returns [] on failure so the report degrades to "no segment data".
 *
 * @param {string} accessToken
 * @param {string} metaCampaignId
 * @param {string} userId
 * @param {object} [options] - { datePreset } (default "maximum") or { timeRange }
 * @returns {Promise<object[]>}
 */
export async function fetchCampaignBreakdownRows(accessToken, metaCampaignId, userId, options = {}) {
  if (!accessToken || !metaCampaignId) return [];
  const opts = options.timeRange
    ? { timeRange: options.timeRange }
    : { datePreset: options.datePreset || "maximum" };
  // ⚠️ `level` IS WHAT PUTS campaign_id ON EACH ROW. Without it Meta returns no id, every row's
  // key is null, and dedupeRowsByKey throws them ALL away: the campaign-wide age, gender,
  // placement and device split read empty in every analysis from 2026-08-26 to 2026-10-29.
  const campaignOpts = { ...opts, level: "campaign", limit: 1000 };

  // Age and gender split into their own calls for the same reason as the cron sync:
  // one row per breakdown VALUE, so an age bucket isn't collapsed across genders.
  //
  // ⚠️ THE AD-SET ROWS ARE WHAT AN AUDIENCE MOVE STANDS ON. Audience is set per ad set, and a
  // campaign-wide age split cannot say which of two ad sets is buying the 18-24s that never
  // convert. Country and region exist only at this grain, for a location move. Rows come back
  // tagged entity_type "adset", so the campaign summary keeps reading only its own.
  const adSetOpts = { ...opts, level: "adset", limit: 1000 };
  const [ages, genders, placements, devices, setAges, setGenders, setCountries, setRegions] = await Promise.allSettled([
    getInsightsByAge(accessToken, metaCampaignId, campaignOpts),
    getInsightsByGender(accessToken, metaCampaignId, campaignOpts),
    getInsightsByPlacement(accessToken, metaCampaignId, campaignOpts),
    getInsightsByDevice(accessToken, metaCampaignId, campaignOpts),
    getInsightsByAge(accessToken, metaCampaignId, adSetOpts),
    getInsightsByGender(accessToken, metaCampaignId, adSetOpts),
    getInsightsByCountry(accessToken, metaCampaignId, adSetOpts),
    getInsightsByRegion(accessToken, metaCampaignId, adSetOpts),
  ]);

  const rows = [];
  const breakdownMap = [
    { result: ages, type: "age", level: "campaign" },
    { result: genders, type: "gender", level: "campaign" },
    { result: placements, type: "placement", level: "campaign" },
    { result: devices, type: "device", level: "campaign" },
    { result: setAges, type: "age", level: "adset" },
    { result: setGenders, type: "gender", level: "adset" },
    { result: setCountries, type: "country", level: "adset" },
    { result: setRegions, type: "region", level: "adset" },
  ];
  for (const { result, type, level } of breakdownMap) {
    if (result.status !== "fulfilled") continue;
    for (const row of result.value.data || []) {
      const br = transformBreakdownRow(row, userId, level, type);
      if (br) rows.push(br);
    }
  }
  return dedupeRowsByKey(rows, breakdownRowKey).rows;
}
