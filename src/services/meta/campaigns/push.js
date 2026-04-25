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
import { createAd, createCreative } from "@/services/meta/ads/write";
import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { toPlatformObjective } from "@/lib/ads/business/objectiveMapping";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { buildAssetFeedSpec } from "@/services/meta/ads/buildAssetFeedSpec";
import { resolveSpecialAdCategories } from "@/lib/ads/business/specialAdCategories";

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

/** Map Blot objective to Meta optimization_goal + promoted_object. */
function resolveOptimization(planData, pixelId) {
  const obj = planData.objective;
  const event = planData.optimization_event || "PURCHASE";
  if (obj === "SALES") {
    if (!pixelId) throw new Error("SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    return { optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS", promotedObject: { pixel_id: pixelId, custom_event_type: event } };
  }
  if (obj === "LEADS") {
    if (!pixelId) throw new Error("LEADS campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    return { optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS", promotedObject: { pixel_id: pixelId, custom_event_type: "LEAD" } };
  }
  if (obj === "TRAFFIC") return { optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS", promotedObject: null };
  if (obj === "AWARENESS") return { optimizationGoal: "REACH", billingEvent: "IMPRESSIONS", promotedObject: null };
  if (obj === "ENGAGEMENT") return { optimizationGoal: "POST_ENGAGEMENT", billingEvent: "IMPRESSIONS", promotedObject: null };
  return { optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS", promotedObject: null };
}

/** Map objective to default Meta CTA type. */
function defaultCta(objective) {
  if (objective === "SALES") return "SHOP_NOW";
  if (objective === "LEADS") return "SIGN_UP";
  return "LEARN_MORE";
}

/** Append UTM params to a URL. */
function appendUtms(url, campaignName, angleId) {
  if (!url) return url;
  try {
    const u = new URL(url);
    u.searchParams.set("utm_source", "meta");
    u.searchParams.set("utm_medium", "paid");
    u.searchParams.set("utm_campaign", campaignName);
    if (angleId) u.searchParams.set("utm_content", angleId);
    return u.toString();
  } catch {
    return url;
  }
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
  pageId: pageIdOverride, brandKit,
}) {
  const createdCampaignIds = []; // track for cleanup on failure

  try {
    const pageId = pageIdOverride || await fetchPageId(accessToken, adAccountId);
    if (!pageId) {
      throw new Error("No Facebook Page found. Connect a Facebook Page to your ad account before pushing ads.");
    }

    const metaObjective = toPlatformObjective(planData.objective, "meta");
    const { optimizationGoal, billingEvent, promotedObject } = resolveOptimization(planData, pixelId);
    const ctaType = defaultCta(planData.objective);
    // brandKit carries { industry, sub_niche }. sub_niche is the per-campaign
    // answer (from plan_data) for the 5 ambiguous industries. Together they
    // determine the final special_ad_categories array Meta requires.
    const specialAdCategories = resolveSpecialAdCategories(brandKit || {}, brandKit?.sub_niche || null);
    const isLifetime = planData.budget_period === "lifetime" || planData.budget_period === "total";
    const campaigns = getCampaignsFromPlan(planData);

    const campaignResults = [];

    for (const campaignEntry of campaigns) {
      const result = await pushSingleCampaign({
        accessToken, adAccountId, pageId, campaignEntry, planData, campaignName,
        metaObjective, optimizationGoal, billingEvent, promotedObject,
        ctaType, specialAdCategories, isLifetime,
        experiments, generatedAds, landingPageUrl,
      });
      createdCampaignIds.push(result.metaCampaignId);
      campaignResults.push(result);
    }

    return { campaignResults, status: "PAUSED" };
  } catch (err) {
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
  accessToken, adAccountId, pageId, campaignEntry, planData, campaignName,
  metaObjective, optimizationGoal, billingEvent, promotedObject,
  ctaType, specialAdCategories, isLifetime,
  experiments, generatedAds, landingPageUrl,
}) {
  const isCBO = campaignEntry.budget_level === "campaign";
  const isDCO = campaignEntry.creative_format === "components";
  const label = campaignEntry.purpose !== "combined"
    ? `${campaignName} — ${campaignEntry.purpose === "test" ? "Testing" : "Scaling"}`
    : campaignName;

  // ── Create campaign ──
  const campaignParams = {
    name: label, objective: metaObjective, status: "PAUSED", specialAdCategories,
  };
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
  }
  const campaign = await createCampaign(accessToken, adAccountId, campaignParams);
  const metaCampaignId = campaign.id;

  // ── Create ad sets ──
  const adSets = campaignEntry.ad_sets || [];
  const metaAdSetIds = [];

  for (const adSet of adSets) {
    // Geo targeting supports three Meta location types:
    //   - countries: nationwide or multi-country
    //   - regions: specific US states (or other country subdivisions)
    //   - custom_locations: radius targeting around a specific lat/lng (for
    //     local businesses; takes precedence over countries when present).
    const targeting = { geo_locations: {} };
    if (adSet.targeting?.custom_locations?.length) {
      targeting.geo_locations.custom_locations = adSet.targeting.custom_locations;
    } else {
      const geoCountries = adSet.targeting?.countries?.length ? adSet.targeting.countries : ["US"];
      targeting.geo_locations.countries = geoCountries;
      if (adSet.targeting?.regions?.length) targeting.geo_locations.regions = adSet.targeting.regions;
    }

    const params = {
      name: adSet.name, campaignId: metaCampaignId, targeting, status: "PAUSED",
      optimizationGoal, billingEvent,
    };

    // ABO: budget on ad sets. CBO: no budget on ad sets (campaign controls it).
    if (!isCBO) {
      if (isLifetime) {
        params.lifetimeBudget = Math.round(planData.budget_cents * (campaignEntry.budget_pct || 100) / 100 * (adSet.budget_split_pct || 100) / 100);
      } else {
        params.dailyBudget = adSet.budget_cents;
      }
    }

    // Schedule applies regardless of budget type — user's picked start/end dates
    // flow to Meta for both daily and lifetime budgets, ABO and CBO adsets.
    if (planData.schedule?.start_date) params.startTime = new Date(planData.schedule.start_date).toISOString();
    if (planData.schedule?.end_date) params.endTime = new Date(planData.schedule.end_date).toISOString();

    if (promotedObject) params.promotedObject = promotedObject;
    const metaAdSet = await createAdSet(accessToken, adAccountId, params);
    metaAdSetIds.push(metaAdSet.id);
  }

  // ── Create creatives + ads ──
  const createdAds = [];

  if (isDCO) {
    // DCO: single creative with asset_feed_spec, one ad per ad set
    await pushDcoCreatives({
      accessToken, adAccountId, pageId, metaAdSetIds,
      generatedAds, experiments, landingPageUrl, ctaType, label,
      createdAds,
    });
  } else {
    // Fixed creatives: one creative per generated ad, one ad per ad set
    await pushFixedCreatives({
      accessToken, adAccountId, pageId, metaAdSetIds,
      generatedAds, experiments, landingPageUrl, ctaType, label,
      createdAds,
    });
  }

  return {
    metaCampaignId,
    campaignRole: campaignEntry.campaign_role || "combined",
    campaignEntityId: campaignEntry.campaign_entity_id || null,
    adSetIds: metaAdSetIds,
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
  accessToken, adAccountId, pageId, metaAdSetIds,
  generatedAds, experiments, landingPageUrl, ctaType, label,
  createdAds,
}) {
  const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");
  if (readyAds.length === 0) return;

  const { assetFeedSpec, objectStorySpec } = buildAssetFeedSpec({
    generatedAds: readyAds, experiments, landingPageUrl, ctaType, pageId,
  });

  const creative = await createCreative(accessToken, adAccountId, {
    name: `${label} — DCO Creative`,
    objectStorySpec,
    assetFeedSpec,
  });

  for (const adSetId of metaAdSetIds) {
    const metaAd = await createAd(accessToken, adAccountId, {
      name: `${label} — DCO Ad`,
      adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
    });
    // DCO: one Meta ad contains all components. Map first generated ad for tracking.
    if (readyAds.length > 0) {
      createdAds.push({ generatedAdId: readyAds[0].id, metaAdId: metaAd.id });
    }
  }
}

/** Create fixed creatives (one per generated ad) and attach to ad sets. */
async function pushFixedCreatives({
  accessToken, adAccountId, pageId, metaAdSetIds,
  generatedAds, experiments, landingPageUrl, ctaType, label,
  createdAds,
}) {
  const expMap = Object.fromEntries(experiments.map((e) => [e.id, e]));
  const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");

  for (const ad of readyAds) {
    const exp = expMap[ad.experiment_id] || {};
    const angleId = exp.angle_id || "";
    const message = (Array.isArray(exp.primary_text) ? exp.primary_text[0] : "") || (Array.isArray(exp.hooks) ? exp.hooks[0] : "") || "";
    const headline = (Array.isArray(exp.headlines) ? exp.headlines[0] : "") || ad.title || label;
    const adLinkUrl = appendUtms(landingPageUrl, label, angleId);

    const creative = await createCreative(accessToken, adAccountId, {
      name: `${label} — ${angleId || "Creative"} — ${ad.id.slice(0, 8)}`,
      objectStorySpec: {
        page_id: pageId,
        link_data: {
          picture: ad.image_url,
          link: adLinkUrl || undefined,
          message,
          name: headline,
          ...(adLinkUrl && { call_to_action: { type: ctaType, value: { link: adLinkUrl } } }),
        },
      },
    });

    for (const adSetId of metaAdSetIds) {
      const metaAd = await createAd(accessToken, adAccountId, {
        name: `${headline} — ${angleId || "Ad"}`,
        adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
      });
      createdAds.push({ generatedAdId: ad.id, metaAdId: metaAd.id });
    }
  }
}
