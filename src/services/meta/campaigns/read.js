/**
 * Meta Marketing API - Campaign read operations (internal)
 * All responses are transformed; no raw tokens or secrets exposed.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { CAMPAIGN_READ_STATUSES } from "../statusFilters";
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
  // Archived campaigns are included unless the caller narrows it — Meta's default
  // would drop them (see statusFilters.js).
  const params = {
    fields: CAMPAIGN_FIELDS,
    effective_status: JSON.stringify(options.status || CAMPAIGN_READ_STATUSES),
  };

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

/**
 * Has THIS one campaign charged anything in the last 7 days?
 *
 * Same window and same threshold as getRecentlySpendingCampaigns, which answers
 * it for a whole account in one call. The list can afford that shape; a detail
 * page looking at one campaign should not scan the account to find out about it.
 *
 * ⚠️ NO ROWS IS NOT A FAILURE. Meta returns an empty data set for a window with
 * no delivery, which is precisely "spent nothing" — a real answer, not a missing
 * one. Only a thrown request is unknown, and that stays unknown rather than
 * collapsing into "not spending", because the two lead to opposite words on
 * screen.
 */
export async function getCampaignSpendStatus(accessToken, campaignId) {
  const client = createMetaClient(accessToken);
  try {
    const res = await client.request(`/${campaignId}/insights`, {
      params: { date_preset: "last_7d", fields: "spend" },
    });
    const spend = parseFloat(res.data?.[0]?.spend || 0);
    return { isSpending: spend > 0, spendStatusUnknown: false };
  } catch (err) {
    console.warn("[Meta] Failed to fetch campaign spend status:", err.message);
    return { isSpending: false, spendStatusUnknown: true };
  }
}

/**
 * ⚠️ THE EXTRAS ARGUMENT IS NOT OPTIONAL HERE, WHATEVER THE SIGNATURE SAYS.
 * This used to call transformCampaign with two arguments, so `isSpending` fell
 * to its `|| false` default on every single-campaign read — and the campaign
 * page derives its status pill from exactly that flag. The result was a page
 * that could not display "Live on Meta" at all: every ACTIVE campaign, spending
 * or not, resolved to "Idle on Meta". The list view had it right all along,
 * which is why the two surfaces disagreed about the same campaign.
 */
/**
 * ⚠️ THE THREE CALLS FAIL INDEPENDENTLY, AND ONLY THE FIRST ONE IS THE CAMPAIGN.
 * This was a bare Promise.all of three requests, so a throttle on ANY of them
 * rejected the whole thing — and the analyzer calls this as `.catch(() => null)`,
 * which then discarded the objective, status, budget, bid strategy, promoted
 * object and issues together. Losing the objective is not a degraded read: with
 * no objective, profileForObjective falls to its Sales default, and a LEADS
 * campaign gets graded on purchases it will never have. That shipped a "0
 * conversions" verdict to a live account on 2026-08-26 while Meta reported 1 lead.
 *
 * getCampaigns (the list form, above) already had this right — per-campaign
 * try/catch around insights, falling back to transformCampaign(campaign, null).
 * The single-campaign read now matches it. The node request is deliberately NOT
 * caught here: without it there is no campaign to return, and that is a real
 * error the caller must see rather than a field to degrade.
 *
 * `skipInsights` is for callers that already hold this campaign's insights.
 * transformCampaign only uses them for its `insights` block and `result`, so a
 * caller reading node fields alone pays a whole extra Meta request for output it
 * discards — and pays it inside the concurrency burst that causes the throttle in
 * the first place.
 */
export async function getCampaign(accessToken, campaignId, options = {}) {
  const client = createMetaClient(accessToken);
  const [campaign, insights, spendStatus] = await Promise.all([
    client.request(`/${campaignId}`, { params: { fields: CAMPAIGN_FIELDS } }),
    options.skipInsights
      ? Promise.resolve(null)
      : getCampaignInsights(accessToken, campaignId, {
          datePreset: options.datePreset,
          timeRange: options.timeRange,
        }).catch((err) => {
          // Insights are a metrics block on top of the campaign, not the campaign.
          // Degrade to zeros rather than taking the identity down with them.
          console.warn(`[Meta] getCampaign(${campaignId}): insights failed, returning node only:`, err.message);
          return null;
        }),
    getCampaignSpendStatus(accessToken, campaignId),
  ]);
  return transformCampaign(campaign, insights, spendStatus);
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
  "timezone_name",
].join(",");

export async function getAdAccountSpendingStatus(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  // Meta ad-account nodes require the `act_` prefix. Callers may pass the raw numeric id
  // (e.g. a campaign's `account_id`), so normalize it or the node 404s (GraphMethodException).
  const nodeId = String(adAccountId).startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const account = await client.request(`/${nodeId}`, {
    params: { fields: ACCOUNT_FIELDS },
  });

  // ⚠️ Meta reports "no spending limit" as spend_cap "0", not as a missing field. Read as a
  // cap of $0, every account with no limit looked "limit reached, can't deliver" (caught
  // 2026-10-07 on nomohaus: active, spending today, flagged as stopped by its limit).
  const capValue = parseInt(account.spend_cap, 10);
  const spendCap = capValue > 0 ? capValue : null;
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
    timezone: account.timezone_name || null,
    canDeliver: account.account_status === 1 && !isSpendLimitReached,
    deliveryIssue: isSpendLimitReached
      ? "Account spend limit reached"
      : account.account_status !== 1
        ? `Account ${accountStatusMap[account.account_status] || "issue"}`
        : null,
  };
}
