/**
 * Meta Marketing API - Ad set read operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { ADSET_READ_STATUSES } from "../statusFilters";
import { ADSET_FIELDS, ADSET_INSIGHTS_FIELDS } from "./fields";
import { transformAdSet } from "./transform";

export async function getAdSets(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  // Archived ad sets included unless the caller narrows it (see statusFilters.js).
  const params = {
    fields: ADSET_FIELDS,
    effective_status: JSON.stringify(options.status || ADSET_READ_STATUSES),
  };

  const response = await client.request(`/${campaignId}/adsets`, { params });
  const adsets = response.data || [];

  if (options.includeInsights !== false) {
    const adsetsWithInsights = await Promise.all(
      adsets.map(async (adset) => {
        try {
          const insights = await getAdSetInsights(accessToken, adset.id, {
            datePreset: options.datePreset,
            timeRange: options.timeRange,
          });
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
  const params = {
    fields: ADSET_FIELDS,
    effective_status: JSON.stringify(options.status || ADSET_READ_STATUSES),
  };
  if (options.campaignIds) {
    params.filtering = JSON.stringify([
      { field: "campaign.id", operator: "IN", value: options.campaignIds },
    ]);
  }
  const response = await client.request(`/${adAccountId}/adsets`, { params });
  return (response.data || []).map((adset) => transformAdSet(adset, null));
}

/**
 * `{ insights: false }` reads the settings alone. An edit's before/after read never looks at
 * performance, and the lifetime insights call was the slowest of the six Meta calls one
 * targeting edit used to make (dogfood, 2026-10-29).
 */
export async function getAdSet(accessToken, adsetId, { insights = true } = {}) {
  const client = createMetaClient(accessToken);
  const adset = await client.request(`/${adsetId}`, {
    params: { fields: ADSET_FIELDS },
  });
  const data = insights ? await getAdSetInsights(accessToken, adsetId) : null;
  return transformAdSet(adset, data);
}

export async function getAdSetInsights(accessToken, adsetId, options = {}) {
  const client = createMetaClient(accessToken);
  try {
    const params = { fields: ADSET_INSIGHTS_FIELDS };
    if (options.timeRange) {
      params.time_range = JSON.stringify({
        since: options.timeRange.since,
        until: options.timeRange.until,
      });
    } else {
      params.date_preset = options.datePreset || "maximum";
    }
    const response = await client.request(`/${adsetId}/insights`, { params });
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
