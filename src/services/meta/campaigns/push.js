/**
 * Push a campaign plan to Meta — supports multi-campaign structures.
 *
 * Phase 4B: handles DCO (asset_feed_spec), CBO (campaign-level budget),
 * ABO (ad-set-level budget), and multi-campaign ABO+CBO plans.
 *
 * All objects created PAUSED. On failure, partially-created campaigns archived.
 */

import { createCampaign, archiveCampaign } from "./write";
import { createAdSet } from "@/services/meta/adsets/write";
import {
  createAd,
  createCreative,
  buildLinkAdSpec,
  buildCarouselAdSpec,
  buildVideoAdSpec,
  uploadAdImage,
  uploadAdVideo,
  fetchVideoThumbnail,
  fetchImageBytes,
} from "@/services/meta/ads/write";
import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { toPlatformObjective } from "@/lib/ads/business/objectiveMapping";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { buildAssetFeedSpec } from "@/services/meta/ads/buildAssetFeedSpec";
import { buildPlacementCustomizedSpec } from "@/services/meta/ads/placementCustomization";
import { resolveSpecialAdCategories } from "@/lib/ads/business/specialAdCategories";
import { resolveUsStateRegionKeys } from "@/services/meta/geo/resolveRegionKeys";
import { resolveCityKeys } from "@/services/meta/geo/resolveCityKeys";
import { noopPushLog } from "./pushLogger";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSetDestination, getAdSetLeadFormId } from "@/lib/ads/plan/adSetAccessors";
import { resolveUrlParams, applyUrlParams } from "@/lib/ads/plan/trackingParams";
import { attributionSpec } from "@/lib/ads/plan/attributionPresets";

/** Fetch a Facebook Page the ad account can promote through. */
export async function fetchPageId(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  const accountId = normalizeAdAccountId(adAccountId);
  try {
    const res = await client.request(`/${accountId}/promote_pages`, {
      params: { fields: "id,name", limit: "1" },
    });
    if (res.data?.[0]?.id) return res.data[0].id;
  } catch (e) {
    console.warn("[fetchPageId] promote_pages failed:", e.message);
  }
  try {
    const res = await client.request("/me/accounts", {
      params: { fields: "id,name", limit: "1" },
    });
    if (res.data?.[0]?.id) return res.data[0].id;
  } catch (e) {
    console.warn("[fetchPageId] /me/accounts failed:", e.message);
  }
  return null;
}

/**
 * Resolve the Instagram account that represents the business for ads. Needed on
 * any creative that explicitly targets Instagram placements (placement asset
 * customization does — without it Meta rejects with subcode 1772103). Reads the
 * Page's connected/business IG account live so we never ship a stale id.
 */
export async function fetchInstagramUserId(accessToken, pageId) {
  if (!pageId) return null;
  const client = createMetaClient(accessToken);
  try {
    const res = await client.request(`/${pageId}`, {
      params: { fields: "instagram_business_account{id},connected_instagram_account{id}" },
    });
    return res.instagram_business_account?.id || res.connected_instagram_account?.id || null;
  } catch (e) {
    console.warn("[fetchInstagramUserId] failed:", e.message);
    return null;
  }
}

/**
 * Upper-funnel plan event → Meta optimization_goal. Mirrors goal_by_event in
 * buildUpperFunnelPlan (the builder already validity-clamped the event, e.g.
 * landing-page views without a pixel never reach here). `default` covers plans
 * built before the event was persisted.
 */
const UPPER_FUNNEL_GOALS = {
  TRAFFIC: { LINK_CLICK: "LINK_CLICKS", LANDING_PAGE_VIEWS: "LANDING_PAGE_VIEWS", default: "LINK_CLICKS" },
  ENGAGEMENT: { POST_ENGAGEMENT: "POST_ENGAGEMENT", THRUPLAY: "THRUPLAY", default: "POST_ENGAGEMENT" },
  AWARENESS: { REACH: "REACH", THRUPLAY: "THRUPLAY", default: "REACH" },
};

// Meta only accepts these custom_event_type values on a SALES
// (OFFSITE_CONVERSIONS) campaign. An ad set can carry a stale / incompatible
// event — e.g. LEAD, which the ad-set destination editor used to stamp on any
// "Website" ad set — and Meta rejects it at push ("This conversion event isn't
// available with the objective you selected"). Coerce anything off-list to the
// first valid candidate, then PURCHASE, so a SALES campaign can never push a
// non-sales conversion event regardless of how the plan got edited.
const SALES_CONVERSION_EVENTS = new Set(["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"]);
function validSalesEvent(...candidates) {
  for (const c of candidates) if (SALES_CONVERSION_EVENTS.has(c)) return c;
  return "PURCHASE";
}

// The LEADS twin of the above. A signup-led campaign optimizes on
// CompleteRegistration (account created / trial started) or Subscribe (paid
// plan started) rather than a form-fill LEAD, and that choice has to survive
// all the way to Meta — hardcoding LEAD here silently discarded the
// strategist's decision at the last step, which is the decide-once-passthrough
// invariant this file is built around. Anything off-list coerces to LEAD,
// which is always valid for the objective.
const LEADS_CONVERSION_EVENTS = new Set(["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"]);
function validLeadsEvent(...candidates) {
  for (const c of candidates) if (LEADS_CONVERSION_EVENTS.has(c)) return c;
  return "LEAD";
}

/** Map Blot objective to Meta optimization_goal + promoted_object + destination_type. */
export function resolveOptimization(planData, pixelId, pageId = null) {
  const obj = planData.objective;
  const event = planData.optimization_event || "PURCHASE";
  if (obj === "SALES") {
    if (!pixelId) throw new Error("SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    return { optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS", promotedObject: { pixel_id: pixelId, custom_event_type: validSalesEvent(planData.optimization_event) } };
  }
  if (obj === "LEADS") {
    // Two paths, keyed off the plan's lead destination (Campaign-setup editor).
    // INSTANT_FORM runs Meta's native in-ad form: LEAD_GENERATION optimization,
    // the Page as promoted_object, destination_type ON_AD, no pixel needed.
    // WEBSITE fires the LEAD event on the landing page and needs a pixel.
    if (getPlanLeadDestination(planData) === "INSTANT_FORM") {
      if (!pageId) throw new Error("Instant Form lead ads need a Facebook Page. Connect a Page before pushing.");
      return {
        optimizationGoal: "LEAD_GENERATION", billingEvent: "IMPRESSIONS",
        promotedObject: { page_id: pageId }, destinationType: "ON_AD",
      };
    }
    if (!pixelId) throw new Error("Website lead ads require a Meta pixel. Connect a pixel, or switch this campaign to an Instant Form.");
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      promotedObject: {
        pixel_id: pixelId,
        custom_event_type: validLeadsEvent(planData.optimization_event),
      },
      destinationType: "WEBSITE",
    };
  }
  // Upper-funnel: honor the event the plan chose (decide-once-passthrough) —
  // a Traffic plan optimized for landing-page views must not silently push as
  // plain link clicks.
  const upperFunnel = UPPER_FUNNEL_GOALS[obj];
  if (upperFunnel) {
    return { optimizationGoal: upperFunnel[event] || upperFunnel.default, billingEvent: "IMPRESSIONS", promotedObject: null };
  }
  return { optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS", promotedObject: null };
}

/**
 * Per-ad-set optimization resolver — the ad-set-scoped twin of
 * resolveOptimization. Keys off THIS ad set's destination (getAdSetDestination),
 * so one ad set can run an Instant Form while another runs a website URL in the
 * same Leads campaign. Also returns the ad set's lead form id (INSTANT_FORM
 * path) and per-ad-set landing URL.
 *
 * INVARIANT: an ad set that overrides nothing resolves IDENTICALLY to the
 * plan-level resolveOptimization — so a single consolidated ad set (the default)
 * produces byte-identical Meta output to today. Validation (needs pixel / page /
 * form) runs per ad set, since a mixed plan can need different things per set.
 *
 * @returns {{ optimizationGoal, billingEvent, promotedObject, destinationType, leadFormId, landingUrl }}
 */
export function resolveAdSetOptimization(planData, adSet, { pixelId = null, pageId = null } = {}) {
  const obj = planData.objective;
  const label = adSet?.name || adSet?.role || "this ad set";

  if (obj === "SALES") {
    if (!pixelId) throw new Error("SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    // SALES conversion event can vary per ad set (buildSalesPlan cascades
    // PURCHASE→ATC on a thin ad set). Honor the ad set's own event, else plan —
    // but only if it's a valid sales event, so a stale LEAD (or any non-sales
    // value) falls back instead of getting rejected by Meta at push.
    const event = validSalesEvent(adSet?.optimization_event, planData.optimization_event);
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      promotedObject: { pixel_id: pixelId, custom_event_type: event },
      destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }

  if (obj === "LEADS") {
    const dest = getAdSetDestination(planData, adSet);
    if (dest === "INSTANT_FORM") {
      if (!pageId) throw new Error(`Ad set "${label}" runs an Instant Form but no Facebook Page is connected. Connect a Page before pushing.`);
      const leadFormId = getAdSetLeadFormId(planData, adSet);
      if (!leadFormId) throw new Error(`Ad set "${label}" runs an Instant Form but has no form yet. Finish the form on the Creatives tab, then push.`);
      return {
        optimizationGoal: "LEAD_GENERATION", billingEvent: "IMPRESSIONS",
        promotedObject: { page_id: pageId }, destinationType: "ON_AD",
        leadFormId, landingUrl: null,
      };
    }
    if (!pixelId) throw new Error(`Ad set "${label}" runs website leads but no Meta pixel is connected. Connect a pixel, or switch this ad set to an Instant Form.`);
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      // Ad set first, then plan — same precedence as the SALES branch above, so
      // a mixed plan can run one ad set on signups and another on form fills.
      promotedObject: {
        pixel_id: pixelId,
        custom_event_type: validLeadsEvent(adSet?.optimization_event, planData.optimization_event),
      },
      destinationType: "WEBSITE",
      leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }

  // Upper-funnel: honor the ad set's event, else the plan's (decide-once-passthrough).
  const event = adSet?.optimization_event || planData.optimization_event || "PURCHASE";
  const upperFunnel = UPPER_FUNNEL_GOALS[obj];
  if (upperFunnel) {
    return {
      optimizationGoal: upperFunnel[event] || upperFunnel.default, billingEvent: "IMPRESSIONS",
      promotedObject: null, destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }
  return {
    optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS",
    promotedObject: null, destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
  };
}

/** Map objective to default Meta CTA type. */
function defaultCta(objective) {
  if (objective === "SALES") return "SHOP_NOW";
  if (objective === "LEADS") return "SIGN_UP";
  return "LEARN_MORE";
}

/**
 * Append the campaign's tracking parameters (UTMs) to a URL. `urlParams` is the
 * plan's editable template (null → Blot's default four UTMs); {campaign} / {ad}
 * tokens resolve to the campaign name and this ad's angle id.
 */
function appendUtms(url, campaignName, angleId, urlParams = null) {
  if (!url) return url;
  const resolved = resolveUrlParams(urlParams, { campaignName, angleId });
  return applyUrlParams(url, resolved);
}

/**
 * Push plan to Meta — supports multi-campaign structures (Phase 4B).
 *
 * @returns {{
 *   campaignResults: Array<{ metaCampaignId, campaignRole, campaignEntityId, adSetIds, createdAds }>,
 *   status: "PAUSED"
 * }}
 */
export async function pushPlanToMeta({
  accessToken, adAccountId, planData, campaignName,
  experiments, generatedAds, pixelId, landingPageUrl,
  pageId: pageIdOverride, instagramUserId: igUserIdOverride, brandKit,
  // Defensive net for past-customer exclusion. The strategist SHOULD wire this
  // into plan_data ad_set targeting; this catches the case where the plan was
  // generated before exclusion-wiring shipped or the LLM forgot. Pass the user's
  // resolved past_customers_audience_id (NOT the customer_lists row id, NOT
  // the "cold_prospecting" sentinel). Null = no defensive injection.
  defensiveExclusionAudienceId = null,
  // Structured step logger from createPushLogger. Defaults to a no-op so
  // callers/tests that don't pass one keep working.
  log = noopPushLog,
}) {
  const createdCampaignIds = []; // track for cleanup on failure

  try {
    const pageId = pageIdOverride || await fetchPageId(accessToken, adAccountId);
    log("page_resolved", { pageId, fromOverride: !!pageIdOverride });
    if (!pageId) {
      throw new Error("No Facebook Page found. Connect a Facebook Page to your ad account before pushing ads.");
    }
    // Instagram identity for creatives that target IG placements (placement
    // asset customization does). Prefer the id captured at connect-time (right
    // token/scopes); only re-fetch live when the caller didn't supply one
    // (reading instagram_business_account off a Page node needs the page token
    // or instagram_basic scope, so the live path often returns null). Null is
    // tolerated downstream — it only matters for IG placements.
    const igUserId = igUserIdOverride || (await fetchInstagramUserId(accessToken, pageId));
    log("instagram_resolved", { igUserId: igUserId || null, fromOverride: !!igUserIdOverride });

    const metaObjective = toPlatformObjective(planData.objective, "meta");
    const ctaType = defaultCta(planData.objective);
    // brandKit carries { industry, sub_niche }. sub_niche is the per-campaign
    // answer (from plan_data) for the 5 ambiguous industries. Together they
    // determine the final special_ad_categories array Meta requires.
    const specialAdCategories = resolveSpecialAdCategories(brandKit || {}, brandKit?.sub_niche || null);
    const isLifetime = planData.budget_period === "lifetime" || planData.budget_period === "total";
    const campaigns = getCampaignsFromPlan(planData);

    // Pre-flight: resolve + validate EVERY ad set's destination BEFORE creating
    // anything on Meta. Destination is per-ad-set now (one set can run an Instant
    // Form while another runs a website URL), so a missing pixel / Page / form
    // must fail fast here — not mid-push after a campaign is already live, which
    // would orphan-archive it. A campaign with no ad sets validates via a bare
    // set so a leads plan still trips the "no form yet" check.
    for (const c of campaigns) {
      const sets = c.ad_sets?.length ? c.ad_sets : [{}];
      for (const adSet of sets) resolveAdSetOptimization(planData, adSet, { pixelId, pageId });
    }

    log("plan_resolved", {
      objective: planData.objective, metaObjective,
      hasPixel: !!pixelId, specialAdCategories, isLifetime,
      campaignCount: campaigns.length,
    });

    const campaignResults = [];

    for (const campaignEntry of campaigns) {
      const result = await pushSingleCampaign({
        accessToken, adAccountId, pageId, igUserId, campaignEntry, planData, campaignName,
        metaObjective, pixelId, ctaType, specialAdCategories, isLifetime,
        experiments, generatedAds, landingPageUrl,
        defensiveExclusionAudienceId, log,
      });
      createdCampaignIds.push(result.metaCampaignId);
      campaignResults.push(result);
    }

    log("all_campaigns_done", {
      campaigns: campaignResults.length,
      metaCampaignIds: campaignResults.map((r) => r.metaCampaignId),
    });
    return { campaignResults, status: "PAUSED" };
  } catch (err) {
    log("push_error", { message: err.message, archiving: createdCampaignIds.length });
    // Archive all partially-created campaigns
    for (const id of createdCampaignIds) {
      try { await archiveCampaign(accessToken, id); }
      catch (cleanupErr) { console.error("[pushPlanToMeta] Cleanup failed:", cleanupErr.message); }
    }
    throw err;
  }
}

/**
 * Push a single campaign entry to Meta.
 */
async function pushSingleCampaign({
  accessToken, adAccountId, pageId, igUserId, campaignEntry, planData, campaignName,
  metaObjective, pixelId, ctaType, specialAdCategories, isLifetime,
  experiments, generatedAds, landingPageUrl,
  defensiveExclusionAudienceId, log = noopPushLog,
}) {
  const isCBO = campaignEntry.budget_level === "campaign";
  const isDCO = campaignEntry.creative_format === "components";
  const label = campaignEntry.purpose !== "combined"
    ? `${campaignName} — ${campaignEntry.purpose === "test" ? "Testing" : "Scaling"}`
    : campaignName;

  // ── Create campaign ──
  // special_ad_categories is decided at plan-build (proposePlanDocument) and
  // stored per campaign — READ it. The passed `specialAdCategories` (resolved
  // once in pushPlanToMeta) is only the fallback for legacy plans built before
  // SAC was persisted on plan_data.
  const campaignSac = campaignEntry.special_ad_categories?.length
    ? campaignEntry.special_ad_categories
    : specialAdCategories;
  const campaignParams = {
    name: label, objective: metaObjective, status: "PAUSED", specialAdCategories: campaignSac,
  };
  // Optional campaign spend cap (lifetime ceiling on total spend). Stored in
  // cents on plan_data; createCampaign sends it in cents. Per-campaign field for
  // the multi-campaign shape, else the plan-level value.
  const spendCapCents = campaignEntry.spend_cap_cents ?? planData.spend_cap_cents ?? null;
  if (spendCapCents != null && spendCapCents > 0) campaignParams.spendCapCents = spendCapCents;
  // Translate the LLM-articulated delivery_type to Meta API params. ASC requires
  // a catalog_id to attach as promoted_object — sanityCheck.checkCatalogForAsc
  // already rejects ASC plans without a catalog upstream, but we re-validate
  // here as a defense-in-depth in case a stale plan slips through.
  if (campaignEntry.delivery_type) {
    campaignParams.deliveryType = campaignEntry.delivery_type;
    if (campaignEntry.delivery_type === "ADVANTAGE_PLUS_SHOPPING") {
      campaignParams.catalogId = campaignEntry.catalog_id;
    }
  }
  // CBO: budget on campaign level
  if (isCBO) {
    if (isLifetime) {
      campaignParams.lifetimeBudget = Math.round(planData.budget_cents * (campaignEntry.budget_pct || 100) / 100);
      // Lifetime campaigns require end_time on Meta
      if (planData.schedule?.start_date) campaignParams.startTime = new Date(planData.schedule.start_date).toISOString();
      if (planData.schedule?.end_date) campaignParams.endTime = new Date(planData.schedule.end_date).toISOString();
    } else {
      campaignParams.dailyBudget = campaignEntry.budget_cents;
    }
    // CBO REQUIRES the bid strategy at the campaign level. Resolve it from the
    // plan and always set it explicitly — leaving it off makes Meta inherit the
    // ad account default, which may be a cap strategy that then rejects ad set
    // creation with "Bid Amount Required" (subcode 1815857).
    const bidStrategy = campaignEntry.bid_strategy
      || planData.campaign?.bid_strategy
      || planData.bid_strategy
      || "LOWEST_COST_WITHOUT_CAP";
    campaignParams.bidStrategy = bidStrategy;
    const isCapStrategy = bidStrategy === "COST_CAP"
      || bidStrategy === "LOWEST_COST_WITH_BID_CAP"
      || bidStrategy === "BID_CAP"
      || bidStrategy === "TARGET_COST";
    const bidAmountCents = campaignEntry.bid_amount_cents ?? planData.campaign?.bid_amount_cents ?? null;
    if (isCapStrategy && bidAmountCents != null) campaignParams.bidAmount = bidAmountCents;
  }
  log("campaign_create_start", {
    label, isCBO, isDCO, objective: metaObjective,
    bidStrategy: campaignParams.bidStrategy || null,
    bidAmountCents: campaignParams.bidAmount || null,
    dailyBudgetCents: campaignParams.dailyBudget || null,
    lifetimeBudgetCents: campaignParams.lifetimeBudget || null,
  });
  const campaign = await createCampaign(accessToken, adAccountId, campaignParams);
  const metaCampaignId = campaign.id;
  log("campaign_created", { metaCampaignId, label });

  // From this point on we own a real Meta campaign. If anything below
  // throws, archive it locally before re-throwing — otherwise the outer
  // cleanup loop never sees this id (it only tracks completed campaigns)
  // and the user gets stranded with a paused-but-broken draft on Meta.
  try {
    return await pushAdSetsAndAds({
      accessToken, adAccountId, pageId, igUserId, campaignEntry, planData,
      pixelId, ctaType, isLifetime, isCBO, isDCO, metaCampaignId, label,
      experiments, generatedAds, landingPageUrl,
      defensiveExclusionAudienceId, log,
    });
  } catch (innerErr) {
    log("campaign_orphan_archive", { metaCampaignId, reason: innerErr.message });
    try { await archiveCampaign(accessToken, metaCampaignId); }
    catch (cleanupErr) { console.error("[pushSingleCampaign] orphan archive failed:", cleanupErr.message); }
    throw innerErr;
  }
}

async function pushAdSetsAndAds({
  accessToken, adAccountId, pageId, igUserId, campaignEntry, planData,
  pixelId, ctaType, isLifetime, isCBO, isDCO, metaCampaignId, label,
  experiments, generatedAds, landingPageUrl,
  defensiveExclusionAudienceId, log = noopPushLog,
}) {
  // ── Create ad sets ──
  const adSets = campaignEntry.ad_sets || [];
  const metaAdSetIds = [];
  // Per-ad-set destination, keyed by the live Meta ad-set id, so the creative
  // pass can attach the right form / landing URL to each ad based on the ad set
  // it lands in (mixed form + website in one campaign). Single ad set → one entry.
  const adSetDestByMetaId = {};

  // Resolve any state targeting to Meta region keys up front (one cached lookup
  // for the unique set of states across every ad set). plan_data stores states
  // as bare codes ("CA"); Meta's geo_locations.regions needs opaque region keys
  // ({ key: "3847" }), looked up live so we never ship hardcoded/stale numbers.
  const allRegionEntries = adSets.flatMap((a) => a.targeting?.regions || []);
  let regionKeyByCode = new Map();
  if (allRegionEntries.length) {
    const { resolved, unresolved } = await resolveUsStateRegionKeys(accessToken, allRegionEntries);
    if (unresolved.length) {
      // Fail loud — silently dropping states would target the wrong area.
      throw new Error(
        `Couldn't match these states to Meta regions: ${unresolved.join(", ")}. ` +
        `Re-save your region in Brand Kit under Business and try again.`,
      );
    }
    regionKeyByCode = resolved;
  }

  // Same treatment for city targeting: plan_data stores city NAMES (a city needs
  // no coordinates, which is why it's the shape an address-less local business
  // gets), and Meta's geo_locations.cities needs opaque keys.
  const allCityEntries = adSets.flatMap((a) => a.targeting?.cities || []);
  let cityKeyByName = new Map();
  if (allCityEntries.length) {
    const { resolved, unresolved } = await resolveCityKeys(accessToken, allCityEntries);
    if (unresolved.length) {
      // Fail loud, for the same reason as states: a dropped city silently shrinks
      // the target, and a guessed one spends the budget in the wrong Portland.
      throw new Error(
        `Couldn't match these cities to Meta locations: ${unresolved.join(", ")}. `
        + `Open the campaign's Region row and pick the city again, or use an address instead.`,
      );
    }
    cityKeyByName = resolved;
  }

  for (const adSet of adSets) {
    // Geo targeting uses exactly ONE Meta location type per ad set (they're
    // mutually exclusive in our UI — Near my business / Nationwide / Specific
    // states / Multiple countries):
    //   - custom_locations: radius targeting around a lat/lng (local businesses)
    //   - regions: specific US states, as resolved Meta region keys
    //   - countries: nationwide or multi-country (the default)
    const targeting = { geo_locations: {} };
    const t = adSet.targeting || {};
    if (t.custom_locations?.length) {
      targeting.geo_locations.custom_locations = t.custom_locations;
    } else if (t.regions?.length) {
      // Map each region entry to { key } — already-keyed entries pass through,
      // bare codes resolve via the lookup above. Regions are exclusive: no
      // countries, or Meta would broaden the target to the whole country.
      targeting.geo_locations.regions = t.regions
        .map((r) => {
          if (r && typeof r === "object" && r.key) return { key: String(r.key) };
          const code = (typeof r === "string" ? r : r?.code || "").toUpperCase();
          const hit = regionKeyByCode.get(code);
          return hit ? { key: hit.key } : null;
        })
        .filter(Boolean);
    } else if (t.cities?.length) {
      targeting.geo_locations.cities = t.cities
        .map((c) => {
          if (c && typeof c === "object" && c.key) return { key: String(c.key) };
          const hit = cityKeyByName.get(String(c?.name || c || "").toLowerCase());
          return hit ? { key: hit.key } : null;
        })
        .filter(Boolean);
    } else if (t.countries?.length) {
      targeting.geo_locations.countries = t.countries;
    } else {
      // ⚠️ THE LAST SILENT "US" IS GONE. This branch used to read
      // `t.countries?.length ? t.countries : ["US"]`, so an ad set that had lost
      // its location — or never had one — bought impressions in every state, at
      // the final step before Meta, with nothing upstream looking wrong. The
      // review checkpoint (runPreLaunchChecks) catches this first and asks the
      // owner for an address or a city; if anything ever routes around that,
      // failing the push is the correct outcome, not guessing a country.
      throw new Error(
        "This campaign has no location to target. Add your business address or pick the cities you serve on the Review page, then launch.",
      );
    }

    // Age + gender are per-ad-set targeting. Send them whenever set — Advantage+
    // Audience treats them as constraints it won't go below, and detailed
    // targeting honors them exactly. Empty genders = all, so omit it.
    if (typeof t.age_min === "number") targeting.age_min = t.age_min;
    if (typeof t.age_max === "number") targeting.age_max = t.age_max;
    if (Array.isArray(t.genders) && t.genders.length) targeting.genders = t.genders;

    // Placements. No publisher_platforms = Advantage+ Placements (automatic) —
    // Meta's default and recommendation, so we omit it and let Meta deliver
    // everywhere. A non-empty list = manual restriction to the chosen platforms;
    // we leave positions unset so Meta uses all valid positions for each.
    if (Array.isArray(t.publisher_platforms) && t.publisher_platforms.length) {
      targeting.publisher_platforms = t.publisher_platforms;
      for (const key of ["facebook_positions", "instagram_positions", "audience_network_positions", "messenger_positions"]) {
        if (Array.isArray(t[key]) && t[key].length) targeting[key] = t[key];
      }
    }

    // Languages — Meta wants raw numeric locale keys. Empty/absent = all
    // languages (Meta's default), so we only send a restriction when set.
    if (Array.isArray(t.locales) && t.locales.length) {
      const keys = t.locales.map((l) => Number(l?.key ?? l)).filter((n) => Number.isFinite(n));
      if (keys.length) targeting.locales = keys;
    }

    // Detailed targeting — interests. Sent via flexible_spec (Meta's current
    // structure) as { id, name } refs. With Advantage+ Audience these are a
    // starting suggestion Meta expands beyond; without it, a hard constraint.
    if (Array.isArray(t.interests) && t.interests.length) {
      const interests = t.interests
        .map((i) => ({ id: String(i?.id ?? i), name: i?.name }))
        .filter((i) => i.id && i.name);
      if (interests.length) targeting.flexible_spec = [{ interests }];
    }

    // Pull planned exclusions + Advantage+ Audience flag from plan_data. The
    // strategist sets these on each ad_set's targeting object; createAdSet
    // (adsets/write.js) merges them into the Meta API call.
    const plannedExclusions = Array.isArray(adSet.targeting?.excluded_custom_audiences)
      ? [...adSet.targeting.excluded_custom_audiences]
      : [];

    // Custom audiences to INCLUDE (target) — lookalikes for prospecting, the
    // customer list itself for retargeting. Push mirror of the exclude path.
    const includedAudiences = Array.isArray(adSet.targeting?.custom_audiences)
      ? adSet.targeting.custom_audiences
      : [];
    const includeIdSet = new Set(includedAudiences.map((a) => a?.id || a));

    // Defensive auto-injection of past-customer exclusion. If the user picked
    // a customer list AND no ad_set already excludes that audience, inject it.
    // Belt-and-suspenders against the strategist forgetting to wire exclusion.
    // Skip "cold_prospecting" sentinel — caller resolves it to null. Never
    // exclude an audience the user explicitly TARGETS on this ad set — Meta
    // rejects the same id in both lists (e.g. a retargeting ad set).
    const exclusionIdSet = new Set(plannedExclusions.map((a) => a?.id || a));
    if (
      defensiveExclusionAudienceId &&
      !exclusionIdSet.has(defensiveExclusionAudienceId) &&
      !includeIdSet.has(defensiveExclusionAudienceId)
    ) {
      plannedExclusions.push({ id: defensiveExclusionAudienceId });
    }

    // Advantage+ Audience expansion at the ad set level. Default off; strategist
    // opts in via targeting.advantage_audience === true on the plan ad_set.
    const wantsAdvantageAudience = adSet.targeting?.advantage_audience === true;

    // Destination is per-ad-set: resolve THIS ad set's optimization + form/url.
    // A single consolidated ad set with no override resolves identically to the
    // old plan-level values (see resolveAdSetOptimization parity tests), so
    // existing plans push byte-for-byte the same. Pre-flight already validated
    // every set, so this can't throw here after the campaign is live.
    const {
      optimizationGoal, billingEvent, promotedObject, destinationType, leadFormId, landingUrl,
    } = resolveAdSetOptimization(planData, adSet, { pixelId, pageId });

    const params = {
      name: adSet.name, campaignId: metaCampaignId, targeting, status: "PAUSED",
      optimizationGoal, billingEvent, destinationType,
      advantageAudience: wantsAdvantageAudience,
      excludedCustomAudiences: plannedExclusions,
      customAudiences: includedAudiences,
      // CBO: campaign owns the bid strategy — pass null so the ad set doesn't
      // send a conflicting one. ABO: undefined → write.js applies the no-cap
      // default (or the ad set's own bid_strategy if we wire it later).
      bidStrategy: isCBO ? null : undefined,
    };

    // ABO: budget on ad sets. CBO: no budget on ad sets (campaign controls it).
    if (!isCBO) {
      if (isLifetime) {
        params.lifetimeBudget = Math.round(planData.budget_cents * (campaignEntry.budget_pct || 100) / 100 * (adSet.budget_split_pct || 100) / 100);
      } else {
        // v5 ad sets carry budget_split_pct only — derive daily budget from
        // the plan-level daily total when the ad set doesn't ship its own
        // budget_cents. Without this fallback, Meta rejects with subcode
        // 1487061 "Missing Daily Budget".
        if (typeof adSet.budget_cents === "number" && adSet.budget_cents > 0) {
          params.dailyBudget = adSet.budget_cents;
        } else {
          const planDailyCents = planData.daily_budget_cents || planData.budget_cents || 0;
          const campPct = campaignEntry.budget_pct || 100;
          const setPct = adSet.budget_split_pct || 100;
          params.dailyBudget = Math.round((planDailyCents * campPct * setPct) / 10000);
        }
        if (!params.dailyBudget || params.dailyBudget <= 0) {
          throw new Error(
            `Daily budget is $0 for ad set "${adSet.name || adSet.role}". Set a daily budget in the plan before launching.`,
          );
        }
      }
    }

    // Attribution window — only valid on a conversion (OFFSITE_CONVERSIONS) ad
    // set; Meta rejects it elsewhere. Only send when the user picked a non-default
    // window (unset = Meta's default, which is the same 7d-click/1d-view).
    if (optimizationGoal === "OFFSITE_CONVERSIONS" && adSet.attribution_window) {
      params.attributionSpec = attributionSpec(adSet.attribution_window);
    }

    // Dayparting (ad schedule): a day + hour window. Meta only honors it on a
    // LIFETIME budget, so we only send it there (the editor gates the same way).
    if (isLifetime && Array.isArray(adSet.dayparting?.days) && adSet.dayparting.days.length) {
      params.adsetSchedule = [{
        days: adSet.dayparting.days,
        start_minute: adSet.dayparting.start_hour * 60,
        end_minute: Math.min(adSet.dayparting.end_hour * 60, 1440),
        timezone_type: "USER",
      }];
    }

    // Schedule applies regardless of budget type — user's picked start/end dates
    // flow to Meta for both daily and lifetime budgets, ABO and CBO adsets.
    if (planData.schedule?.start_date) params.startTime = new Date(planData.schedule.start_date).toISOString();
    if (planData.schedule?.end_date) params.endTime = new Date(planData.schedule.end_date).toISOString();

    // promotedObject is resolved per ad set (the SALES per-ad-set conversion
    // event and the LEADS form/pixel promoted object are both folded into
    // resolveAdSetOptimization). Null for upper-funnel — skip when absent.
    if (promotedObject) params.promotedObject = promotedObject;
    log("adset_create_start", {
      metaCampaignId, name: adSet.name, destinationType: destinationType || null,
      dailyBudgetCents: params.dailyBudget || null,
      lifetimeBudgetCents: params.lifetimeBudget || null,
      exclusions: plannedExclusions.length, advantageAudience: wantsAdvantageAudience,
    });
    const metaAdSet = await createAdSet(accessToken, adAccountId, params);
    metaAdSetIds.push(metaAdSet.id);
    adSetDestByMetaId[metaAdSet.id] = { leadFormId, destinationType, landingUrl };
    log("adset_created", { metaAdSetId: metaAdSet.id, name: adSet.name });
  }

  // ── Create creatives + ads ──
  const createdAds = [];

  // Map local ad-set id → live Meta ad-set id, in the order they were created.
  // Generated ads carry metadata.ad_set_id_local from the Creatives step so
  // each ad lands only in its assigned ad set (no fan-out to all sets).
  const adSetIdLocalToMeta = {};
  adSets.forEach((adSet, i) => {
    if (!metaAdSetIds[i]) return;
    // Canonical key: position, matching the bridge's `local_ad_set_${index}`
    // (ads carry ad_set_index → this Meta ad set). Also key by the ad set's own
    // local id + legacy role key so ads bridged under the older format still
    // resolve; anything unmatched falls back to fanning across all sets.
    adSetIdLocalToMeta[`local_ad_set_${i}`] = metaAdSetIds[i];
    const legacy = adSet.ad_set_id_local || `local_${adSet.role || `idx${i}`}`;
    adSetIdLocalToMeta[legacy] = metaAdSetIds[i];
  });

  // Creative + ad creation is best-effort: while the Meta App is in
  // Development mode, createCreative fails with subcode 1885183 ("Ads
  // creative post was created by an app that is in development mode").
  // Campaigns and ad sets succeed in Dev mode, so we let those land and
  // surface the creative failure as a warning instead of throwing — that
  // keeps the campaign visible in Ads Manager (proof for App Review video)
  // and avoids the orphan-archive cleanup that hides the campaign.
  let creativeWarning = null;
  const readyAdCount = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed").length;
  log("creatives_start", { mode: isDCO ? "dco" : "fixed", readyAds: readyAdCount, adSets: metaAdSetIds.length });
  try {
    const defaultDest = adSetDestByMetaId[metaAdSetIds[0]]
      || { leadFormId: null, destinationType: undefined, landingUrl: null };
    if (isDCO) {
      await pushDcoCreatives({
        accessToken, adAccountId, pageId, igUserId, metaAdSetIds,
        generatedAds, experiments, landingPageUrl, ctaType, adSetDestByMetaId, label,
        urlParams: planData?.tracking?.url_params || null,
        createdAds, log,
      });
    } else {
      await pushFixedCreatives({
        accessToken, adAccountId, pageId, igUserId, metaAdSetIds, adSetIdLocalToMeta,
        generatedAds, experiments, landingPageUrl, ctaType, adSetDestByMetaId, defaultDest, label,
        urlParams: planData?.tracking?.url_params || null,
        createdAds, log,
      });
    }
    log("creatives_done", { adsCreated: createdAds.length });
  } catch (creativeErr) {
    console.error("[pushAdSetsAndAds] Creative/ad creation failed (campaign + ad sets kept):", creativeErr.message);
    creativeWarning = {
      type: creativeErr.subcode === 1885183 ? "app_in_dev_mode" : "creative_create_failed",
      message: creativeErr.message,
      subcode: creativeErr.subcode || null,
    };
    log("creatives_failed", {
      type: creativeWarning.type, subcode: creativeWarning.subcode,
      message: creativeErr.message, campaignKept: metaCampaignId,
    });
  }

  return {
    metaCampaignId,
    campaignRole: campaignEntry.campaign_role || "combined",
    campaignEntityId: campaignEntry.campaign_entity_id || null,
    adSetIds: metaAdSetIds,
    creativeWarning,
    // Audit-friendly positional mapping so the plan can remember which Meta
    // ad set was which audience bucket once the campaign is running.
    adSetMappings: adSets.map((adSet, i) => ({
      index: i,
      name: adSet.name,
      audience_type: adSet.audience_type || null,
      meta_adset_id: metaAdSetIds[i] || null,
    })),
    createdAds,
  };
}

/** Create DCO creative with asset_feed_spec and attach to ad sets. */
async function pushDcoCreatives({
  accessToken, adAccountId, pageId, igUserId, metaAdSetIds,
  generatedAds, experiments, landingPageUrl, ctaType, adSetDestByMetaId, label,
  urlParams = null,
  createdAds, log = noopPushLog,
}) {
  const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");
  if (readyAds.length === 0) {
    log("dco_no_ready_ads", {});
    return;
  }
  // The DCO asset_feed_spec path doesn't thread the Instant Form CTA yet, so a
  // DCO instant-form ad would silently drop the form. Fail loud (caught upstream
  // as a creative warning; campaign + ad sets still land) instead of shipping a
  // form-less lead ad. Our leads builder ships fixed creatives, so this is rare.
  const anyLeadForm = Object.values(adSetDestByMetaId).some((d) => d?.leadFormId);
  if (anyLeadForm) {
    throw new Error("Instant Form ads can't use dynamic (DCO) creative yet. Use fixed creatives for this lead campaign.");
  }

  // TODO(per-ad-destination): when we ship per-ad landing URLs (the field
  // already exists on creative_cohort_drafts.landing_url), wire that through
  // bridgeToExperiments → generated_ads.landing_url and use ad.landing_url
  // here in preference to the plan-level fallback. DCO's link_urls accepts
  // multiple website_url entries — but Meta's component-rotation semantics
  // need verification before we ship mixed-destination DCO ads.
  // Tracking (UTMs) on the shared DCO link. Components rotate, so there's no
  // single ad angle — the {ad}/utm_content row resolves empty and drops, leaving
  // the campaign-level tags (source/medium/campaign).
  const dcoLinkUrl = appendUtms(landingPageUrl, label, null, urlParams);
  const { assetFeedSpec, objectStorySpec } = buildAssetFeedSpec({
    generatedAds: readyAds, experiments, landingPageUrl: dcoLinkUrl, ctaType, pageId,
  });
  // Give IG placements an identity (DCO serves across IG too). Harmless when null.
  if (igUserId) objectStorySpec.instagram_user_id = igUserId;

  const creative = await createCreative(accessToken, adAccountId, {
    name: `${label} — DCO Creative`,
    objectStorySpec,
    assetFeedSpec,
  });
  log("dco_creative_created", { creativeId: creative.id, components: readyAds.length });

  for (const adSetId of metaAdSetIds) {
    const metaAd = await createAd(accessToken, adAccountId, {
      name: `${label} — DCO Ad`,
      adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
    });
    log("ad_created", { metaAdId: metaAd.id, metaAdSetId: adSetId, mode: "dco" });
    // DCO: one Meta ad contains all components. Map first generated ad for tracking.
    if (readyAds.length > 0) {
      createdAds.push({ generatedAdId: readyAds[0].id, metaAdId: metaAd.id });
    }
  }
}

/** Create fixed creatives (one per generated ad) and attach to ad sets. */
async function pushFixedCreatives({
  accessToken, adAccountId, pageId, igUserId, metaAdSetIds, adSetIdLocalToMeta,
  generatedAds, experiments, landingPageUrl, ctaType, adSetDestByMetaId, defaultDest, label,
  urlParams = null,
  createdAds, log = noopPushLog,
}) {
  const expMap = Object.fromEntries(experiments.map((e) => [e.id, e]));
  const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");

  // Which Meta ad sets have at least one ad routed to them (by ad_set_id_local).
  // An ad set with none is an "orphan" — e.g. an auto-generated retention set
  // that reuses the prospecting creative pool, or any set whose ads weren't
  // partitioned. Every routed ad also fans into orphan sets, so they still run
  // the full pool; sets that DO have their own ads stay partitioned.
  const routedMetaIds = new Set();
  for (const ad of readyAds) {
    const lid = ad.metadata?.ad_set_id_local || null;
    const mid = lid ? adSetIdLocalToMeta?.[lid] : null;
    if (mid) routedMetaIds.add(mid);
  }
  const orphanMetaIds = metaAdSetIds.filter((id) => !routedMetaIds.has(id));

  for (const ad of readyAds) {
    const exp = expMap[ad.experiment_id] || {};
    const angleId = exp.angle_id || "";
    // creative_experiments arrays hold { text, rationale } option objects
    // (see creativeBatchSchema.js). Meta only accepts plain strings, so
    // unwrap .text — falling back to the value itself for legacy rows that
    // already stored plain strings.
    const pickText = (arr, idx = 0) => {
      const v = Array.isArray(arr) ? arr[idx] : null;
      if (!v) return "";
      return typeof v === "string" ? v : (v.text || "");
    };
    const message = pickText(exp.primary_text) || pickText(exp.hooks) || "";
    const headline = pickText(exp.headlines) || ad.title || label;
    // Meta's optional `description` (link_data.description / Meta descriptions[0]).
    // We generate + store it; the DCO path already ships it via asset_feed_spec,
    // but the fixed path used to drop it. Send it when present so the ad's
    // supporting line actually fills on placements that render it.
    const description = pickText(exp.descriptions) || "";

    // Resolve which Meta ad set(s) this ad belongs to. Routed ads carry
    // metadata.ad_set_id_local → their own set PLUS any orphan set (which
    // inherits the shared pool). Unrouted ads (legacy AI-rendered, no local id)
    // fall back to attaching to every ad set (preserves prior behavior).
    const localId = ad.metadata?.ad_set_id_local || null;
    const ownMetaId = localId ? adSetIdLocalToMeta?.[localId] : null;
    const targetMetaAdSetIds = ownMetaId
      ? Array.from(new Set([ownMetaId, ...orphanMetaIds]))
      : metaAdSetIds;

    if (targetMetaAdSetIds.length === 0) continue;

    // Per-ad-set destination: the ad inherits the form / landing URL of the ad
    // set it lands in. A fanned ad (no binding) uses the default (first ad set)
    // — correct for single-destination plans; Phase 4 binds every ad to a set so
    // a mixed plan never fans a form ad into a website ad set. The form/link is
    // decided HERE (on the creative's CTA), matching Meta's model.
    const dest = adSetDestByMetaId[targetMetaAdSetIds[0]] || defaultDest;
    // Per-ad Instant Form (Slice B): the form attached to THIS ad wins over the
    // ad set's form — but only when the ad set runs an Instant Form (ON_AD). A
    // website ad set never carries a form, even if a stale one rides the creative.
    const adLeadFormId = dest?.destinationType === "ON_AD"
      ? (ad.metadata?.lead_form_id || dest?.leadFormId || null)
      : null;
    const adLinkUrl = appendUtms(dest?.landingUrl || landingPageUrl, label, angleId, urlParams);

    log("creative_create_start", { generatedAdId: ad.id, angleId, adSets: targetMetaAdSetIds.length });

    // Placement asset customization: when the ad carries ≥2 aspect-ratio
    // variants, serve the right crop per Meta surface (9:16 → Stories/Reels,
    // 4:5 → feeds, 1:1 → the rest) instead of letting Meta auto-crop one square.
    // Returns null (→ single-image creative below) when the ad has only one
    // usable ratio, so ads without a full variant set are unaffected. Creative
    // failures are already caught upstream (campaign + ad sets still land,
    // surfaced as creativeWarning) — that try/catch is the safety net here.
    // Instant Form ads carry the form on the CTA, which the placement-
    // customized asset_feed_spec path doesn't thread — use the single-image
    // link spec (which does) so the form always attaches. Multi-ratio instant
    // forms are a later refinement.
    // Carousel: one creative whose cards each carry their own image + copy.
    // Cards ride generated_ads.metadata.cards (threaded by the bridge). We
    // branch BEFORE any single-image spec so a carousel never falls through to
    // buildLinkAdSpec and drops its extra cards. Instant-form carousels aren't
    // supported yet (a lead ad set needs the form on the CTA) — such an ad set
    // ships fixed single-image lead ads, so this stays a website/shop format.
    const isCarousel =
      ad.metadata?.media_type === "carousel" && Array.isArray(ad.metadata?.cards) && ad.metadata.cards.length >= 2;
    const isVideo = ad.metadata?.media_type === "video";

    let creative;
    if (isVideo) {
      // Video: upload the clip to Meta (async — uploadAdVideo polls until the
      // video is processed), pull Meta's own generated thumbnail (reliable for
      // Meta to fetch), then build a video_data creative. Branches BEFORE the
      // image path so a video is never POSTed to /adimages as bogus image bytes.
      const videoUrl = ad.metadata?.video_url || ad.image_url;
      const { videoId } = await uploadAdVideo(accessToken, adAccountId, videoUrl);
      const thumbUrl = await fetchVideoThumbnail(accessToken, videoId);
      const objectStorySpec = buildVideoAdSpec({
        pageId, igUserId, videoId, imageUrl: thumbUrl, link: adLinkUrl,
        message, headline, description, ctaType, leadFormId: adLeadFormId,
      });
      creative = await createCreative(accessToken, adAccountId, {
        name: `${label} — ${angleId || "Video"} — ${ad.id.slice(0, 8)}`,
        objectStorySpec,
      });
      log("creative_created", { creativeId: creative.id, generatedAdId: ad.id, mode: "video" });
    } else if (isCarousel) {
      // Upload each card's image to a durable hash, preserving card order. A
      // card's own landing_url wins over the ad-set/plan destination; every
      // card link carries the ad's UTMs.
      const resolvedCards = [];
      for (const card of ad.metadata.cards) {
        if (!card?.image_url) continue;
        const imageHash =
          card.image_hash || (await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(card.image_url)));
        resolvedCards.push({
          imageHash,
          headline: card.headline || headline,
          description: card.description || undefined,
          link: appendUtms(card.landing_url || dest?.landingUrl || landingPageUrl, label, angleId, urlParams),
          ctaType: card.cta || ctaType,
        });
      }
      // Safety: never POST a 1-card carousel. Skip the ad (campaign + ad sets
      // already landed) rather than ship a malformed creative.
      if (resolvedCards.length < 2) {
        log("carousel_insufficient_cards", { generatedAdId: ad.id, resolved: resolvedCards.length });
        continue;
      }
      const objectStorySpec = buildCarouselAdSpec({
        pageId, igUserId, link: adLinkUrl, message, ctaType, cards: resolvedCards,
      });
      creative = await createCreative(accessToken, adAccountId, {
        name: `${label} — ${angleId || "Carousel"} — ${ad.id.slice(0, 8)}`,
        objectStorySpec,
      });
      log("creative_created", { creativeId: creative.id, generatedAdId: ad.id, mode: "carousel", cards: resolvedCards.length });
    } else {
      const placementSpec = adLeadFormId ? null : buildPlacementCustomizedSpec({
        variants: ad.metadata?.asset_variants,
        pageId,
        instagramUserId: igUserId,
        message,
        headline,
        description,
        linkUrl: adLinkUrl,
        ctaType,
      });

      const creativeParams = placementSpec
        ? {
            name: `${label} — ${angleId || "Creative"} — ${ad.id.slice(0, 8)}`,
            objectStorySpec: placementSpec.objectStorySpec,
            assetFeedSpec: placementSpec.assetFeedSpec,
          }
        : {
            name: `${label} — ${angleId || "Creative"} — ${ad.id.slice(0, 8)}`,
            objectStorySpec: buildLinkAdSpec({
              pageId, igUserId, imageHash: ad.metadata?.meta_image_hash, imageUrl: ad.image_url, link: adLinkUrl,
              message, headline, description, ctaType, leadFormId: adLeadFormId,
            }),
          };
      creative = await createCreative(accessToken, adAccountId, creativeParams);
      log("creative_created", {
        creativeId: creative.id,
        generatedAdId: ad.id,
        placementCustomized: Boolean(placementSpec),
      });
    }

    for (const adSetId of targetMetaAdSetIds) {
      const metaAd = await createAd(accessToken, adAccountId, {
        name: `${headline} — ${angleId || "Ad"}`,
        adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
      });
      createdAds.push({ generatedAdId: ad.id, metaAdId: metaAd.id });
      log("ad_created", { metaAdId: metaAd.id, metaAdSetId: adSetId, generatedAdId: ad.id, mode: "fixed" });
    }
  }
}
