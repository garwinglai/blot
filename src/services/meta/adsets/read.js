/**
 * Meta Marketing API - Ad set read operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { ADSET_FIELDS, ADSET_INSIGHTS_FIELDS } from "./fields";
import { transformAdSet } from "./transform";

export async function getAdSets(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = { fields: ADSET_FIELDS };
  if (options.status) params.effective_status = JSON.stringify(options.status);

  const response = await client.request(`/${campaignId}/adsets`, { params });
  const adsets = response.data || [];

  if (options.includeInsights !== false) {
    const adsetsWithInsights = await Promise.all(
      adsets.map(async (adset) => {
        try {
          const insights = await getAdSetInsights(accessToken, adset.id, options.datePreset);
          return transformAdSet(adset, insights);
        } catch (err) {
          console.warn(`[Meta] Failed to fetch insights for ad set:`, err.message);
          return transformAdSet(adset, null);
        }
      })
    );
    return adsetsWithInsights;
  }
  return adsets.map((adset) => transformAdSet(adset, null));
}

export async function getAdSetsByAccount(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = { fields: ADSET_FIELDS };
  if (options.status) params.effective_status = JSON.stringify(options.status);
  if (options.campaignIds) {
    params.filtering = JSON.stringify([
      { field: "campaign.id", operator: "IN", value: options.campaignIds },
    ]);
  }
  const response = await client.request(`/${adAccountId}/adsets`, { params });
  return (response.data || []).map((adset) => transformAdSet(adset, null));
}

export async function getAdSet(accessToken, adsetId) {
  const client = createMetaClient(accessToken);
  const adset = await client.request(`/${adsetId}`, {
    params: { fields: ADSET_FIELDS },
  });
  const insights = await getAdSetInsights(accessToken, adsetId);
  return transformAdSet(adset, insights);
}

export async function getAdSetInsights(accessToken, adsetId, datePreset = "maximum") {
  const client = createMetaClient(accessToken);
  try {
    const response = await client.request(`/${adsetId}/insights`, {
      params: { fields: ADSET_INSIGHTS_FIELDS, date_preset: datePreset },
    });
    return response.data?.[0] || null;
  } catch (err) {
    if (err.code === 100) return null;
    throw err;
  }
}

export async function getDeliveryEstimate(accessToken, adsetId) {
  const client = createMetaClient(accessToken);
  try {
    const response = await client.request(`/${adsetId}/delivery_estimate`, {
      params: { optimization_goal: "REACH" },
    });
    return response.data?.[0] || null;
  } catch (err) {
    console.warn(`[Meta] Failed to fetch delivery estimate:`, err.message);
    return null;
  }
}
