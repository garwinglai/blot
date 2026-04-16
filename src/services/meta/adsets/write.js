/**
 * Meta Marketing API - Ad set write operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getAdSets } from "./read";
import { normalizeAdAccountId } from "@/services/meta/utils";

export async function createAdSet(accessToken, adAccountId, params) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const body = {
    name: params.name,
    campaign_id: params.campaignId,
    targeting: JSON.stringify(params.targeting || { geo_locations: { countries: [] } }),
    status: params.status || "PAUSED",
  };
  if (params.dailyBudget != null) body.daily_budget = String(params.dailyBudget);
  if (params.lifetimeBudget != null) body.lifetime_budget = String(params.lifetimeBudget);
  if (params.optimizationGoal) body.optimization_goal = params.optimizationGoal;
  if (params.billingEvent) body.billing_event = params.billingEvent;
  body.bid_strategy = params.bidStrategy || "LOWEST_COST_WITHOUT_CAP";
  if (params.promotedObject) body.promoted_object = JSON.stringify(params.promotedObject);
  if (params.startTime) body.start_time = params.startTime;
  if (params.endTime) body.end_time = params.endTime;
  const res = await client.request(`/${accountId}/adsets`, { method: "POST", body });
  return { id: res.id };
}

export async function updateAdSet(accessToken, adsetId, updates) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (updates.name != null) body.name = updates.name;
  if (updates.status != null) body.status = updates.status;
  if (updates.dailyBudget != null) body.daily_budget = String(updates.dailyBudget);
  if (updates.lifetimeBudget != null) body.lifetime_budget = String(updates.lifetimeBudget);
  if (updates.startTime != null) body.start_time = updates.startTime;
  if (updates.endTime != null) body.end_time = updates.endTime;
  if (updates.targeting != null) body.targeting = typeof updates.targeting === "string" ? updates.targeting : JSON.stringify(updates.targeting);
  if (Object.keys(body).length === 0) return { success: true };
  await client.request(`/${adsetId}`, { method: "POST", body });
  return { success: true };
}

export async function copyAdSet(accessToken, adsetId, params = {}) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (params.campaignId) body.campaign_id = params.campaignId;
  if (params.statusOption) body.status_option = params.statusOption;
  if (params.deepCopy != null) body.deep_copy = params.deepCopy;
  if (params.renamePrefix != null) body.rename_prefix = params.renamePrefix;
  if (params.renameSuffix != null) body.rename_suffix = params.renameSuffix;
  const res = await client.request(`/${adsetId}/copies`, { method: "POST", body });
  return { copiedAdSetId: res.copied_adset_id, adObjectIds: res.ad_object_ids };
}

export async function archiveAdSet(accessToken, adsetId) {
  return updateAdSet(accessToken, adsetId, { status: "ARCHIVED" });
}

export async function bulkUpdateAdSets(accessToken, adsetIds, updates) {
  if (!adsetIds?.length) return { successCount: 0, failureCount: 0, results: [] };
  const settled = await Promise.allSettled(
    adsetIds.map((id) => updateAdSet(accessToken, id, updates).then(() => ({ id, success: true })))
  );
  const results = settled.map((p, i) => {
    if (p.status === "fulfilled") return { id: adsetIds[i], success: p.value.success };
    return { id: adsetIds[i], success: false, error: p.reason?.message || String(p.reason) };
  });
  const successCount = results.filter((r) => r.success).length;
  return { successCount, failureCount: results.length - successCount, results };
}

export async function bulkUpdateAdSetsByCampaign(accessToken, campaignId, updates) {
  const adSets = await getAdSets(accessToken, campaignId, { includeInsights: false });
  const ids = (adSets || []).map((a) => a.id).filter(Boolean);
  return bulkUpdateAdSets(accessToken, ids, updates);
}
