/**
 * Meta Marketing API - Campaign write operations (internal)
 * Tokens and account IDs are never logged or exposed in responses.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { AD_READ_STATUSES, ADSET_READ_STATUSES } from "../statusFilters";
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
  /**
   * ⚠️ NO start_time / stop_time. Meta's docs on the campaign object: "At the campaign level,
   * start_time is a read only field. You can setup start_time at the ad set level", and both
   * campaign dates are a "merging of the start_times/stop_times for the ad sets belonging to
   * this campaign". We used to send them on a lifetime CBO create; Meta accepted the call and
   * dropped the fields, so the campaign's dates were only ever coming from its ad sets
   * anyway. push.js writes the flight on each ad set, which is the write that lands.
   */
  // Campaign-level bid strategy. For CBO (budget on the campaign) Meta REQUIRES
  // the bid strategy here — omit it and the campaign silently inherits the ad
  // account's default, which may be a cap strategy (COST_CAP / TARGET_COST)
  // that then rejects ad set creation with subcode 1815857 ("Bid Amount
  // Required"). Cap strategies additionally need bid_amount (in cents).
  if (params.bidStrategy) {
    body.bid_strategy = params.bidStrategy;
    if (params.bidAmount != null) body.bid_amount = String(params.bidAmount);
  }
  // Campaign spend cap — a LIFETIME ceiling on total campaign spend, optional.
  // UNIT: unlike the ACCOUNT spend_cap (setAccountSpendCap, which writes whole
  // dollars), the CAMPAIGN object's spend_cap is in the account currency's
  // minimum unit (cents for USD) per Meta's docs — so we send cents as-is.
  // Campaign creates PAUSED, so the user verifies the cap in Meta before spend.
  if (params.spendCapCents != null && params.spendCapCents > 0) {
    body.spend_cap = String(Math.round(params.spendCapCents));
  }
  body.special_ad_categories = JSON.stringify(params.specialAdCategories || []);
  // Required by Meta whenever a category is declared: the countries it applies in.
  if (params.specialAdCategoryCountry?.length) {
    body.special_ad_category_country = JSON.stringify(params.specialAdCategoryCountry);
  }
  // ABO (no campaign budget) REQUIRES this field explicitly from v24.0: may an
  // ad set lend up to 20% of its daily budget to a sibling that is doing better?
  // The plan answers it (default no, which is what ABO means to most buyers);
  // Meta can only ever turn it OFF later, never on, so the launch answer sticks.
  if (!params.dailyBudget && !params.lifetimeBudget) {
    body.is_adset_budget_sharing_enabled = params.adsetBudgetSharing ? "true" : "false";
  }
  // Advantage+ Shopping Campaigns: Meta auto-picks audiences/placements/budget
  // distribution; required fields are smart_promotion_type and a promoted_object
  // pointing at a product catalog. Without these the campaign creates as a
  // regular Sales campaign — the bug Phase 0 already exposed.
  if (params.deliveryType === "ADVANTAGE_PLUS_SHOPPING") {
    if (!params.catalogId) {
      throw new Error("ADVANTAGE_PLUS_SHOPPING delivery_type requires a catalogId. Connect a Meta product catalog or pick a Manual delivery type.");
    }
    body.smart_promotion_type = "AUTOMATED_SHOPPING_ADS";
    body.promoted_object = JSON.stringify({ catalog_id: params.catalogId });
  }
  const res = await client.request(`/${accountId}/campaigns`, { method: "POST", body });
  return { id: res.id };
}

// Set or remove the AD-ACCOUNT spending limit (the total the whole account may spend).
// UNIT QUIRK (verified empirically): the account `spend_cap` WRITE takes the whole-currency
// amount (dollars for USD) even though the READ returns cents — writing 22000 set a $22,000
// limit, not $220. So we convert the caller's cents to dollars here. "0" removes the limit.
// This is money-critical: callers MUST read back and verify the stored cap (see executeSetSpendCap).
export async function setAccountSpendCap(accessToken, adAccountId, capCents) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  const value = capCents == null ? "0" : String(Math.round(capCents / 100));
  await client.request(`/${accountId}`, {
    method: "POST",
    body: { spend_cap: value },
  });
  return { success: true };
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
  // CAMPAIGN spend cap, in cents — unlike the ACCOUNT one (setAccountSpendCap), which takes
  // whole dollars. "0" removes it, which is why null is sent rather than skipped.
  if (updates.spendCapCents !== undefined) {
    body.spend_cap = String(updates.spendCapCents == null ? 0 : Math.round(updates.spendCapCents));
  }
  // Campaign bid strategy (CBO only — under ABO the ad sets hold it). A cap strategy needs an
  // amount with it and a no-cap strategy refuses one, so they travel together.
  if (updates.bidStrategy != null) {
    body.bid_strategy = updates.bidStrategy;
    if (updates.bidAmount != null) body.bid_amount = String(updates.bidAmount);
  }
  /**
   * ⚠️ THIS IS THE LABEL, NOT THE FLIGHT. Meta's docs on the campaign object: "At the
   * campaign level, start_time is a read only field. You can setup start_time at the ad set
   * level", and both campaign dates are a "merging of the start_times/stop_times for the ad
   * sets belonging to this campaign". So a caller that writes ONLY here has changed nothing
   * — delivery ends when each AD SET's end_time passes, and nothing reads this value back to
   * catch it. editCampaign's "schedule" case is the one safe caller: it sends this and then
   * fans the same dates across every ad set, which is the write that actually lands.
   */
  if (updates.startTime != null) body.start_time = updates.startTime;
  // Meta names the campaign's end `stop_time`, not `end_time` like the ad set's.
  if (updates.endTime !== undefined) body.stop_time = updates.endTime || "";
  if (Object.keys(body).length === 0) return { success: true };
  await client.request(`/${campaignId}`, { method: "POST", body });

  // Verify budget writes actually applied. Meta sometimes returns success on
  // Advantage+ / special-category campaigns but silently no-ops the change.
  // Fetch back and compare — surface a clear error instead of a phantom success.
  if (updates.dailyBudget != null || updates.lifetimeBudget != null) {
    try {
      const read = await client.request(`/${campaignId}`, {
        params: { fields: "daily_budget,lifetime_budget,effective_status,configured_status,special_ad_categories" },
      });
      if (updates.dailyBudget != null) {
        const applied = Number(read?.daily_budget || 0);
        if (applied !== Number(updates.dailyBudget)) {
          throw new Error(
            `Meta accepted the request but did not apply daily_budget. Requested ${updates.dailyBudget} cents, campaign still shows ${applied} cents. ` +
            `This often happens on Advantage+ Shopping campaigns where budget is managed by Meta, or when the campaign is in a locked state. ` +
            `Try changing budget directly in Meta Ads Manager.`
          );
        }
      }
      if (updates.lifetimeBudget != null) {
        const applied = Number(read?.lifetime_budget || 0);
        if (applied !== Number(updates.lifetimeBudget)) {
          throw new Error(
            `Meta accepted the request but did not apply lifetime_budget. Requested ${updates.lifetimeBudget} cents, campaign still shows ${applied} cents.`
          );
        }
      }
    } catch (verifyErr) {
      // Re-throw so the caller writes the error into decision_log and the
      // UI surfaces a real failure instead of a fake "done".
      throw verifyErr;
    }
  }

  return { success: true };
}

export async function archiveCampaign(accessToken, campaignId) {
  return updateCampaign(accessToken, campaignId, { status: "ARCHIVED" });
}

// Set status on any Meta entity (campaign / ad set / ad) by id.
export async function setEntityStatus(accessToken, entityId, status) {
  const client = createMetaClient(accessToken);
  await client.request(`/${entityId}`, { method: "POST", body: { status } });
  return { success: true };
}

/**
 * Set a status and read back what Meta actually stored.
 *
 * ⚠️ THE SWITCH THE OWNER FLIPPED AND THE THING META IS DOING ARE TWO DIFFERENT
 * FACTS, and a toggle that reports the first while claiming the second lies.
 * Turning an ad set on under a paused campaign stores configured_status=ACTIVE
 * and leaves effective_status=CAMPAIGN_PAUSED: the switch is on, nothing
 * delivers. So this returns both, and the caller says which one it means.
 *
 * Separate from setEntityStatus (rather than folded into it) because
 * activateCampaignTree calls that one per child — up to 500 ad sets and 500 ads
 * — and a read-back on each would double a launch's request count for a fact
 * the tree activation re-reads once at the end anyway.
 */
export async function setEntityStatusVerified(accessToken, entityId, status) {
  const client = createMetaClient(accessToken);
  await client.request(`/${entityId}`, { method: "POST", body: { status } });
  const read = await client.request(`/${entityId}`, {
    params: { fields: "configured_status,effective_status" },
  });
  return {
    configuredStatus: read?.configured_status || null,
    effectiveStatus: read?.effective_status || null,
  };
}

// Turn a paused campaign fully live. Push creates the whole tree PAUSED, so a
// campaign's effective status stays paused until its ad sets AND ads are also
// active — flipping only the campaign would deliver nothing. We fetch the live
// children from Meta (authoritative — never trust stale stored ids) and activate
// ads + ad sets first, then the campaign. Child failures are collected, not
// thrown, so a single bad ad doesn't strand the rest paused.
//
// ⚠️ ONLY A TREE THAT WAS NEVER SWITCHED ON (pre-launch audit 2026-10-11). Push leaves every ad
// and ad set PAUSED; a campaign that has run has some switched on, and the paused ones are the
// owner's call (turned off, or killed with an approved card). So when any child is already on,
// this is a resume and only the campaign flips.
export async function activateCampaignTree(accessToken, campaignId) {
  const client = createMetaClient(accessToken);
  // Archived children are excluded — going live must not resurrect an ad the user
  // removed. Named explicitly rather than leaning on Meta's default, since this is a
  // write and the cost of getting it wrong is a live ad nobody approved.
  const [adsetsRes, adsRes] = await Promise.all([
    client.request(`/${campaignId}/adsets`, {
      params: { fields: "id,configured_status", limit: 500, effective_status: JSON.stringify(ADSET_READ_STATUSES) },
    }),
    client.request(`/${campaignId}/ads`, {
      params: { fields: "id,configured_status", limit: 500, effective_status: JSON.stringify(AD_READ_STATUSES) },
    }),
  ]);
  const children = [...(adsetsRes?.data || []), ...(adsRes?.data || [])];
  if (children.some((c) => c.configured_status === "ACTIVE")) {
    await setEntityStatus(accessToken, campaignId, "ACTIVE");
    return { adsets: 0, ads: 0, failures: [], resumed: true };
  }
  const adsetIds = (adsetsRes?.data || []).map((a) => a.id).filter(Boolean);
  const adIds = (adsRes?.data || []).map((a) => a.id).filter(Boolean);

  const failures = [];
  const activate = async (id) => {
    try {
      await setEntityStatus(accessToken, id, "ACTIVE");
    } catch (e) {
      failures.push({ id, error: e?.message || String(e) });
    }
  };

  // Children first (order within a level doesn't matter — effective status is
  // the min across the tree, so a paused parent keeps everything paused until
  // the campaign flips last).
  await Promise.all([...adIds, ...adsetIds].map(activate));
  await setEntityStatus(accessToken, campaignId, "ACTIVE");

  return { adsets: adsetIds.length, ads: adIds.length, failures };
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
