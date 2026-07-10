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
  getInsightsByDemographics,
  getInsightsByPlacement,
  getInsightsByDevice,
} from "@/services/meta/insights";
import { transformCoreRow, transformBreakdownRow, transformFunnelRow } from "./transformMetrics";

const MS_DAY = 86400000;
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

  const [campaigns, adsets, ads, demos, placements, devices] = await Promise.allSettled([
    getDailyInsights(accessToken, adAccountId, { ...opts, level: "campaign" }),
    getDailyInsights(accessToken, adAccountId, { ...opts, level: "adset" }),
    getDailyInsights(accessToken, adAccountId, { ...opts, level: "ad" }),
    getInsightsByDemographics(accessToken, adAccountId, opts),
    getInsightsByPlacement(accessToken, adAccountId, opts),
    getInsightsByDevice(accessToken, adAccountId, opts),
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
    { result: demos, types: [{ field: "age", type: "age" }, { field: "gender", type: "gender" }] },
    { result: placements, types: [{ field: "publisherPlatform", type: "placement" }] },
    { result: devices, types: [{ field: "devicePlatform", type: "device" }] },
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

  return { coreRows, breakdownRows, funnelRows };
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

  const [demos, placements, devices] = await Promise.allSettled([
    getInsightsByDemographics(accessToken, metaCampaignId, opts),
    getInsightsByPlacement(accessToken, metaCampaignId, opts),
    getInsightsByDevice(accessToken, metaCampaignId, opts),
  ]);

  const rows = [];
  const breakdownMap = [
    { result: demos, types: ["age", "gender"] },
    { result: placements, types: ["placement"] },
    { result: devices, types: ["device"] },
  ];
  for (const { result, types } of breakdownMap) {
    if (result.status !== "fulfilled") continue;
    for (const row of result.value.data || []) {
      for (const type of types) {
        const br = transformBreakdownRow(row, userId, "campaign", type);
        if (br) rows.push(br);
      }
    }
  }
  return rows;
}
