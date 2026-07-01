/**
 * Fetch Meta insights for a single user and return DB-ready rows.
 * Parallelizes 5 API calls via Promise.allSettled.
 * First-run backfill: pulls 30 days if no existing data.
 */

import {
  getDailyInsights,
  getInsightsWithBreakdowns,
  getInsightsByDemographics,
  getInsightsByPlacement,
  getInsightsByDevice,
} from "@/services/meta/insights";
import { transformCoreRow, transformBreakdownRow, transformFunnelRow } from "./transformMetrics";

function yesterday() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().split("T")[0];
}

/**
 * @param {string} accessToken
 * @param {string} adAccountId
 * @param {string} userId
 * @param {boolean} isFirstRun - If true, pull last 30 days instead of yesterday
 * @returns {Promise<{ coreRows: object[], breakdownRows: object[], funnelRows: object[] }>}
 */
export async function syncMetaMetrics(accessToken, adAccountId, userId, isFirstRun = false) {
  const opts = isFirstRun
    ? { datePreset: "last_30d" }
    : { timeRange: { since: yesterday(), until: yesterday() } };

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
