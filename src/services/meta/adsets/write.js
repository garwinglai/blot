/**
 * Meta Marketing API - Ad set write operations (internal)
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getAdSets } from "./read";
import { normalizeAdAccountId } from "@/services/meta/utils";

export async function createAdSet(accessToken, adAccountId, params) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);

  // Normalize targeting object so we can layer Advantage+ Audience and
  // excluded_custom_audiences without losing existing fields. Accept either
  // an already-stringified targeting payload or a plain object.
  let targeting = params.targeting || { geo_locations: { countries: [] } };
  if (typeof targeting === "string") {
    try { targeting = JSON.parse(targeting); } catch { targeting = { geo_locations: { countries: [] } }; }
  }

  // Advantage+ Audience expansion (Meta's modern algorithmic targeting). Both answers
  // are sent, because either left unsent gets whatever Meta's account-level default is,
  // which is silent + unstable: 1 lets Meta deliver past the named interests, 0 holds
  // delivery inside them. Undefined stays unsent for callers with no opinion.
  if (typeof params.advantageAudience === "boolean") {
    targeting.targeting_automation = {
      ...(targeting.targeting_automation || {}),
      advantage_audience: params.advantageAudience ? 1 : 0,
    };
  }

  // Custom audiences to EXCLUDE from delivery — most commonly past customers
  // in cold prospecting. Without this, ads waste budget on people who already
  // bought. Merge with anything already set on targeting; dedup by id.
  if (Array.isArray(params.excludedCustomAudiences) && params.excludedCustomAudiences.length > 0) {
    const existing = Array.isArray(targeting.excluded_custom_audiences) ? targeting.excluded_custom_audiences : [];
    const seen = new Set(existing.map((a) => a?.id || a));
    for (const a of params.excludedCustomAudiences) {
      const id = typeof a === "string" ? a : a?.id;
      if (id && !seen.has(id)) {
        existing.push({ id });
        seen.add(id);
      }
    }
    targeting.excluded_custom_audiences = existing;
  }

  // Custom audiences to INCLUDE (target) — e.g. a lookalike for prospecting or
  // the past-customers list itself for retargeting. Mirror of the exclude merge
  // above; dedup by id. Meta rejects an id that appears in both lists, so the UI
  // is 3-state per audience (off / target / exclude) to keep them disjoint.
  if (Array.isArray(params.customAudiences) && params.customAudiences.length > 0) {
    const existing = Array.isArray(targeting.custom_audiences) ? targeting.custom_audiences : [];
    const seen = new Set(existing.map((a) => a?.id || a));
    for (const a of params.customAudiences) {
      const id = typeof a === "string" ? a : a?.id;
      if (id && !seen.has(id)) {
        existing.push({ id });
        seen.add(id);
      }
    }
    targeting.custom_audiences = existing;
  }

  const body = {
    name: params.name,
    campaign_id: params.campaignId,
    targeting: JSON.stringify(targeting),
    status: params.status || "PAUSED",
  };
  if (params.dailyBudget != null) body.daily_budget = String(params.dailyBudget);
  if (params.lifetimeBudget != null) body.lifetime_budget = String(params.lifetimeBudget);
  if (params.optimizationGoal) body.optimization_goal = params.optimizationGoal;
  if (params.billingEvent) body.billing_event = params.billingEvent;
  // bid_strategy belongs on the ad set only for ABO. For CBO the campaign owns
  // it — the caller passes an explicit null to skip it here (sending it would
  // mismatch a campaign-level cap strategy and get rejected). `undefined` keeps
  // the ABO default. Cap strategies on the ad set additionally need bid_amount.
  if (params.bidStrategy !== null) {
    body.bid_strategy = params.bidStrategy || "LOWEST_COST_WITHOUT_CAP";
    if (params.bidAmount != null) body.bid_amount = String(params.bidAmount);
  }
  // Ad set spend limits — the floor and ceiling on what a CAMPAIGN budget may
  // hand this ad set in a day. Meta accepts them only while the campaign holds
  // the budget ("to use this field, daily budget must be specified in the
  // Campaign"), so the caller sends them on the CBO path and never beside an
  // ad set budget of its own.
  if (params.dailyMinSpendTarget != null) body.daily_min_spend_target = String(params.dailyMinSpendTarget);
  if (params.dailySpendCap != null) body.daily_spend_cap = String(params.dailySpendCap);
  if (params.promotedObject) body.promoted_object = JSON.stringify(params.promotedObject);
  // destination_type tells Meta where the conversion happens. We set it
  // explicitly for the Instant Form lead path (ON_AD) — Meta's default
  // inference is wrong there. WEBSITE/other paths pass it through when known.
  if (params.destinationType) body.destination_type = params.destinationType;
  if (params.startTime) body.start_time = params.startTime;
  if (params.endTime) body.end_time = params.endTime;
  // Dayparting — array of { days, start_minute, end_minute, timezone_type }.
  // Meta requires a lifetime budget for this; the caller only sets it there.
  if (Array.isArray(params.adsetSchedule) && params.adsetSchedule.length) {
    body.adset_schedule = JSON.stringify(params.adsetSchedule);
  }
  // Attribution window — array of { event_type, window_days }. Caller gates on a
  // conversion optimization goal (Meta rejects it otherwise).
  if (Array.isArray(params.attributionSpec) && params.attributionSpec.length) {
    body.attribution_spec = JSON.stringify(params.attributionSpec);
  }
  /**
   * Incremental attribution — Meta holds back a group who never see the ad and credits only
   * the difference, instead of crediting the last ad inside a click/view window.
   *
   * ⚠️ ONLY SENT WHEN IT IS ON. Meta needs a conversion objective, a website conversion
   * location and a conversions performance goal for it, and sending `false` everywhere else
   * would put the field on every ad set Blot creates for no reason. Absent is the default.
   * Eligibility is decided before the payload is built — see
   * lib/ads/plan/incrementalAttribution, which is also what greys the option out on the page.
   */
  if (params.isIncrementalAttribution) body.is_incremental_attribution_enabled = "true";
  const res = await client.request(`/${accountId}/adsets`, { method: "POST", body });
  return { id: res.id };
}

/**
 * Change a live ad set.
 *
 * ⚠️ A NULL IS AN INSTRUCTION AND AN UNDEFINED IS SILENCE. Meta clears an optional ceiling
 * when it is sent as "0" and leaves it alone when it is not sent at all, so the two have to
 * stay distinguishable all the way down. `!= null` skips both, which is right for the fields
 * that cannot be cleared; the spend limits and the schedule below test for `undefined`,
 * because "no limit" and "run all the time" are real answers an owner gives.
 */
export async function updateAdSet(accessToken, adsetId, updates, options = {}) {
  const client = createMetaClient(accessToken);
  const body = {};
  if (updates.name != null) body.name = updates.name;
  if (updates.status != null) body.status = updates.status;
  if (updates.dailyBudget != null) body.daily_budget = String(updates.dailyBudget);
  if (updates.lifetimeBudget != null) body.lifetime_budget = String(updates.lifetimeBudget);
  if (updates.startTime != null) body.start_time = updates.startTime;
  if (updates.endTime != null) body.end_time = updates.endTime;
  if (updates.targeting != null) body.targeting = typeof updates.targeting === "string" ? updates.targeting : JSON.stringify(updates.targeting);
  // Ad set spending limits — the floor and ceiling a CAMPAIGN budget may hand this ad set in
  // a day. "0" is how Meta removes one, which is why these are cleared rather than skipped.
  if (updates.dailyMinSpendTarget !== undefined) {
    body.daily_min_spend_target = String(updates.dailyMinSpendTarget ?? 0);
  }
  if (updates.dailySpendCap !== undefined) {
    body.daily_spend_cap = String(updates.dailySpendCap ?? 0);
  }
  // Bid strategy lives on the ad set under ABO. A cap strategy needs an amount with it, and
  // Meta rejects an amount alongside a no-cap strategy, so they move together.
  if (updates.bidStrategy != null) {
    body.bid_strategy = updates.bidStrategy;
    if (updates.bidAmount != null) body.bid_amount = String(updates.bidAmount);
  }
  // Dayparting. An empty array is how Meta goes back to running all the time.
  if (updates.adsetSchedule !== undefined) {
    body.adset_schedule = JSON.stringify(updates.adsetSchedule || []);
  }
  if (Object.keys(body).length === 0) return { success: true };
  // Meta validate-only mode: check the edit (e.g. placement validity) WITHOUT applying it —
  // lets us reject an invalid change before the user approves, not after.
  if (options.validateOnly) body.execution_options = ["validate_only"];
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
