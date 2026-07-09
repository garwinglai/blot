/**
 * Fetch Meta insights for a single user and return DB-ready rows.
 * Parallelizes 5 API calls via Promise.allSettled.
 * Window is gap-aware (resolveSyncWindow): first run backfills 30 days; a normal
 * run re-pulls from the last synced day so a MISSED day fills instead of leaving
 * a permanent hole, and late-attributed conversions refresh.
 */

import {
  getDailyInsights,
  getInsightsWithBreakdowns,
  getInsightsByDemographics,
  getInsightsByPlacement,
  getInsightsByDevice,
} from "@/services/meta/insights";
import { transformCoreRow, transformBreakdownRow, transformFunnelRow } from "./transformMetrics";

const MS_DAY = 86400000;
const isoDay = (d) => d.toISOString().slice(0, 10);
const BACKFILL_CAP_DAYS = 30;

/**
 * Resolve the Meta insights window from the last date already synced for a user.
 * Pure + testable — no DB, no Meta call.
 *
 *  - No prior data → first run, pull the last 30 days (datePreset).
 *  - Prior data → re-pull from the last synced day (inclusive) through yesterday.
 *    Re-pulling the last day catches conversions Meta attributes late; any days
 *    between then and yesterday (a missed/failed cron run) backfill instead of
 *    becoming a permanent hole. Capped at 30 days so a long outage can't pull
 *    years of history in one shot.
 *
 * @param {string|null} lastSyncedDate - YYYY-MM-DD of the freshest synced row, or null
 * @param {Date} [now]
 * @returns {{ datePreset?: string, timeRange?: { since: string, until: string }, firstRun: boolean }}
 */
export function resolveSyncWindow(lastSyncedDate, now = new Date()) {
  if (!lastSyncedDate) return { datePreset: "last_30d", firstRun: true };
  const until = isoDay(new Date(now.getTime() - MS_DAY)); // yesterday
  const capStart = isoDay(new Date(now.getTime() - BACKFILL_CAP_DAYS * MS_DAY));
  let since = lastSyncedDate < capStart ? capStart : lastSyncedDate;
  if (since > until) since = until; // already caught up → normal one-day pull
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

  const [campaigns, ads, demos, placements, devices] = await Promise.allSettled([
    getDailyInsights(accessToken, adAccountId, { ...opts, level: "campaign" }),
    getInsightsWithBreakdowns(accessToken, adAccountId, { ...opts, level: "ad" }),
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
