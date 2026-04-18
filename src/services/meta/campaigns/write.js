/**
 * Meta Marketing API - Campaign write operations (internal)
 * Tokens and account IDs are never logged or exposed in responses.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";

export async function createCampaign(accessToken, adAccountId, params) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const body = {
    name: params.name,
    objective: params.objective,
    status: params.status || "PAUSED",
  };
  if (params.dailyBudget != null) body.daily_budget = String(params.dailyBudget);
  if (params.lifetimeBudget != null) body.lifetime_budget = String(params.lifetimeBudget);
  // Lifetime budget campaigns require end_time (Meta rejects without it)
  if (params.startTime) body.start_time = params.startTime;
  if (params.endTime) body.end_time = params.endTime;
  body.special_ad_categories = JSON.stringify(params.specialAdCategories || []);
  // ABO (no campaign budget) requires this field explicitly
  if (!params.dailyBudget && !params.lifetimeBudget) {
    body.is_adset_budget_sharing_enabled = "false";
  }
  const res = await client.request(`/${accountId}/campaigns`, { method: "POST", body });
  return { id: res.id };
}

export async function copyCampaign(accessToken, campaignId, params = {}) {
  const client = createMetaClient(accessToken);
  const body = {};
  // status_option defaults to PAUSED on Meta's side; only send if non-default
  if (params.statusOption && params.statusOption !== "PAUSED") {
    body.status_option = params.statusOption;
  }
  // deep_copy has a 3-ad limit for sync calls; skip unless explicitly requested
  if (params.deepCopy === true) body.deep_copy = true;
  if (params.renamePrefix != null) body.rename_prefix = params.renamePrefix;
  if (params.renameSuffix != null) body.rename_suffix = params.renameSuffix;
  const res = await client.request(`/${campaignId}/copies`, {
    method: "POST",
    ...(Object.keys(body).length > 0 && { body }),
  });
  return {
    copiedCampaignId: res.copied_campaign_id,
    adObjectIds: res.ad_object_ids,
  };
}

export async function updateCampaign(accessToken, campaignId, updates) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (updates.name != null) body.name = updates.name;
  if (updates.status != null) body.status = updates.status;
  if (updates.dailyBudget != null) body.daily_budget = String(updates.dailyBudget);
  if (updates.lifetimeBudget != null) body.lifetime_budget = String(updates.lifetimeBudget);
  if (Object.keys(body).length === 0) return { success: true };
  await client.request(`/${campaignId}`, { method: "POST", body });
  return { success: true };
}

export async function archiveCampaign(accessToken, campaignId) {
  return updateCampaign(accessToken, campaignId, { status: "ARCHIVED" });
}

export async function bulkUpdateCampaigns(accessToken, campaignIds, updates) {
  if (!campaignIds?.length) return { successCount: 0, failureCount: 0, results: [] };
  const settled = await Promise.allSettled(
    campaignIds.map((id) => updateCampaign(accessToken, id, updates).then(() => ({ id, success: true })))
  );
  const results = settled.map((p, i) => {
    if (p.status === "fulfilled") return { id: campaignIds[i], success: p.value.success };
    return { id: campaignIds[i], success: false, error: p.reason?.message || String(p.reason) };
  });
  const successCount = results.filter((r) => r.success).length;
  return { successCount, failureCount: results.length - successCount, results };
}
