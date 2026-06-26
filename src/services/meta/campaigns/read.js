/**
 * Meta Marketing API - Campaign read operations (internal)
 * All responses are transformed; no raw tokens or secrets exposed.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { CAMPAIGN_FIELDS, INSIGHTS_FIELDS } from "./fields";
import { transformCampaign } from "./transform";

/**
 * Fetch every page of a Graph API edge by following cursor pagination.
 *
 * Meta paginates list edges (campaigns default to 25/page) and our client does a
 * single fetch, so without this an account with >25 campaigns silently loses the
 * tail (e.g. archived campaigns past the first page). We page with the `after`
 * cursor and a hard page cap as a runaway guard.
 */
async function fetchAllPages(client, endpoint, baseParams, { pageSize = 100, maxPages = 25 } = {}) {
  const all = [];
  let after = null;
  for (let page = 0; page < maxPages; page++) {
    const params = { ...baseParams, limit: pageSize, ...(after ? { after } : {}) };
    const res = await client.request(endpoint, { params });
    all.push(...(res.data || []));
    after = res.paging?.cursors?.after;
    if (!res.paging?.next || !after) break;
  }
  return all;
}

export async function getCampaigns(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = { fields: CAMPAIGN_FIELDS };
  if (options.status) params.effective_status = JSON.stringify(options.status);

  const [campaigns, recentSpendInfo] = await Promise.all([
    fetchAllPages(client, `/${adAccountId}/campaigns`, params),
    getRecentlySpendingCampaigns(accessToken, adAccountId),
  ]);

  const insightsOptions = {};
  if (options.timeRange) insightsOptions.timeRange = options.timeRange;
  else if (options.datePreset) insightsOptions.datePreset = options.datePreset;

  const campaignsWithInsights = await Promise.all(
    campaigns.map(async (campaign) => {
      const extras = {
        isSpending: recentSpendInfo.spendingIds.has(campaign.id),
        spendStatusUnknown: recentSpendInfo.unknown,
      };
      try {
        const insights = await getCampaignInsights(accessToken, campaign.id, insightsOptions);
        return transformCampaign(campaign, insights, extras);
      } catch (err) {
        console.warn(`[Meta] Failed to fetch insights for campaign:`, err.message);
        return transformCampaign(campaign, null, extras);
      }
    })
  );
  return campaignsWithInsights;
}

/**
 * Fetch DELETED campaigns via the Insights endpoint.
 *
 * The management edge (/act_ID/campaigns) rejects requests for truly-deleted
 * objects (error 100, subcode 1815001) — it only serves config, which Meta won't
 * return for deleted campaigns. The Insights endpoint, however, DOES return rows
 * for deleted campaigns when you filter on `campaign.effective_status IN [DELETED]`.
 *
 * Caveats baked into the shape this returns:
 *  - Only metrics are available (spend, clicks, conversions, name, id). Config
 *    fields (budget, objective, targeting, dates) don't exist for deleted objects,
 *    so they come back null and render as "—".
 *  - Insights retention is ~37 months; campaigns deleted before that window return
 *    nothing.
 * Degrades gracefully: any failure returns [] so the rest of the list still loads.
 */
export async function getDeletedCampaigns(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  const nodeId = String(adAccountId).startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const params = {
    level: "campaign",
    fields: `campaign_id,campaign_name,${INSIGHTS_FIELDS}`,
    filtering: JSON.stringify([
      { field: "campaign.effective_status", operator: "IN", value: ["DELETED"] },
    ]),
  };
  if (options.timeRange) {
    params.time_range = JSON.stringify({
      since: options.timeRange.since,
      until: options.timeRange.until,
    });
  } else {
    params.date_preset = options.datePreset || "maximum";
  }

  try {
    const rows = await fetchAllPages(client, `/${nodeId}/insights`, params, { pageSize: 200 });
    return rows.map((row) =>
      transformCampaign(
        { id: row.campaign_id, name: row.campaign_name, effective_status: "DELETED" },
        row,
      ),
    );
  } catch (err) {
    console.warn("[Meta] Failed to fetch deleted campaigns:", err.message);
    return [];
  }
}

/**
 * Resolve an ad or ad-set's parent campaign id from Meta — the source of truth for the entity
 * hierarchy. Both `ad` and `adset` nodes expose a `campaign_id` field, so one call covers both.
 * Used for ownership checks that can't rely on locally-cached metrics (e.g. cron not run).
 * Returns the Meta campaign id, or null if the entity is gone / unreadable.
 */
export async function getParentCampaignId(accessToken, entityId) {
  try {
    const client = createMetaClient(accessToken);
    const res = await client.request(`/${entityId}`, { params: { fields: "campaign_id" } });
    return res?.campaign_id || null;
  } catch (err) {
    console.warn("[Meta] getParentCampaignId failed:", err.message);
    return null;
  }
}

/**
 * Single insights call to identify campaigns that have spent in the last 7 days.
 * Returns { spendingIds: Set<campaign_id>, unknown: boolean }.
 *
 * `unknown: true` means the call failed and we couldn't determine spending
 * status. Callers should NOT assume "not spending" in that case.
 *
 * Used to detect "Live but Idle" — campaigns Meta reports as ACTIVE but that
 * haven't actually charged anything recently (budget removed, payment issue,
 * inventory mismatch, all ads disapproved, etc.).
 */
export async function getRecentlySpendingCampaigns(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const spendingIds = new Set();

  try {
    const response = await client.request(`/${adAccountId}/insights`, {
      params: {
        level: "campaign",
        date_preset: "last_7d",
        fields: "campaign_id,spend",
        limit: 1000,
      },
    });
    for (const row of response.data || []) {
      if (!row?.campaign_id) continue;
      if (parseFloat(row.spend || 0) > 0) spendingIds.add(row.campaign_id);
    }
    return { spendingIds, unknown: false };
  } catch (err) {
    console.warn(`[Meta] Failed to fetch recent spend status:`, err.message);
    return { spendingIds, unknown: true };
  }
}

export async function getCampaignInsights(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  try {
    const params = { fields: INSIGHTS_FIELDS };
    if (options.timeRange) {
      params.time_range = JSON.stringify({
        since: options.timeRange.since,
        until: options.timeRange.until,
      });
    } else {
      params.date_preset = options.datePreset || "maximum";
    }
    const response = await client.request(`/${campaignId}/insights`, { params });
    return response.data?.[0] || null;
  } catch (err) {
    if (err.code === 100) return null;
    throw err;
  }
}

export async function getCampaign(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  const campaign = await client.request(`/${campaignId}`, {
    params: { fields: CAMPAIGN_FIELDS },
  });
  const insights = await getCampaignInsights(accessToken, campaignId, {
    datePreset: options.datePreset,
    timeRange: options.timeRange,
  });
  return transformCampaign(campaign, insights);
}

const ACCOUNT_FIELDS = [
  "id",
  "name",
  "account_status",
  "spend_cap",
  "amount_spent",
  "balance",
  "currency",
  "disable_reason",
  "funding_source_details",
].join(",");

export async function getAdAccountSpendingStatus(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  // Meta ad-account nodes require the `act_` prefix. Callers may pass the raw numeric id
  // (e.g. a campaign's `account_id`), so normalize it or the node 404s (GraphMethodException).
  const nodeId = String(adAccountId).startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const account = await client.request(`/${nodeId}`, {
    params: { fields: ACCOUNT_FIELDS },
  });

  const spendCap = account.spend_cap ? parseInt(account.spend_cap, 10) : null;
  const amountSpent = account.amount_spent ? parseInt(account.amount_spent, 10) : 0;
  const isSpendLimitReached = spendCap !== null && amountSpent >= spendCap;

  const accountStatusMap = {
    1: "active",
    2: "disabled",
    3: "unsettled",
    7: "pending_risk_review",
    8: "pending_settlement",
    9: "in_grace_period",
    100: "pending_closure",
    101: "closed",
  };

  return {
    id: account.id,
    name: account.name,
    accountStatus: accountStatusMap[account.account_status] || "unknown",
    accountStatusCode: account.account_status,
    currency: account.currency,
    spendCap,
    amountSpent,
    balance: account.balance ? parseInt(account.balance, 10) : 0,
    isSpendLimitReached,
    disableReason: account.disable_reason || null,
    canDeliver: account.account_status === 1 && !isSpendLimitReached,
    deliveryIssue: isSpendLimitReached
      ? "Account spend limit reached"
      : account.account_status !== 1
        ? `Account ${accountStatusMap[account.account_status] || "issue"}`
        : null,
  };
}
