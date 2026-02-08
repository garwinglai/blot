/**
 * Meta Marketing API - Campaign read operations (internal)
 * All responses are transformed; no raw tokens or secrets exposed.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { CAMPAIGN_FIELDS, INSIGHTS_FIELDS } from "./fields";
import { transformCampaign } from "./transform";

export async function getCampaigns(accessToken, adAccountId, options = {}) {
  const client = createMetaClient(accessToken);
  const params = { fields: CAMPAIGN_FIELDS };
  if (options.status) params.effective_status = JSON.stringify(options.status);

  const response = await client.request(`/${adAccountId}/campaigns`, { params });
  const campaigns = response.data || [];

  const insightsOptions = {};
  if (options.timeRange) insightsOptions.timeRange = options.timeRange;
  else if (options.datePreset) insightsOptions.datePreset = options.datePreset;

  const campaignsWithInsights = await Promise.all(
    campaigns.map(async (campaign) => {
      try {
        const insights = await getCampaignInsights(accessToken, campaign.id, insightsOptions);
        return transformCampaign(campaign, insights);
      } catch (err) {
        console.warn(`[Meta] Failed to fetch insights for campaign:`, err.message);
        return transformCampaign(campaign, null);
      }
    })
  );
  return campaignsWithInsights;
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
  const account = await client.request(`/${adAccountId}`, {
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
