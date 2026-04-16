/**
 * Push a campaign plan to Meta — create campaign, ad sets, creatives, and ads.
 * All objects created PAUSED first, then campaign activated on success.
 * On failure, the partially-created campaign is archived for cleanup.
 */

import { createCampaign, archiveCampaign } from "./write";
import { createAdSet } from "@/services/meta/adsets/write";
import { createAd, createCreative } from "@/services/meta/ads/write";
import { createMetaClient } from "@/services/integrations/meta";
import { normalizeAdAccountId } from "@/services/meta/utils";
import { toPlatformObjective } from "@/lib/ads/business/objectiveMapping";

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
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS",
      billingEvent: "IMPRESSIONS",
      promotedObject: { pixel_id: pixelId, custom_event_type: event },
    };
  }
  if (obj === "LEADS") {
    if (!pixelId) throw new Error("LEADS campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS",
      billingEvent: "IMPRESSIONS",
      promotedObject: { pixel_id: pixelId, custom_event_type: "LEAD" },
    };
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
 * Push plan to Meta: campaign -> ad sets -> creatives -> ads -> activate.
 * @returns {{ metaCampaignId, adSetIds, createdAds: [{ generatedAdId, metaAdId }] }}
 */
export async function pushPlanToMeta({ accessToken, adAccountId, planData, campaignName, experiments, generatedAds, pixelId, landingPageUrl, pageId: pageIdOverride }) {
  let metaCampaignId = null;
  let metaAdSetIds = [];
  let createdAds = [];

  try {
    const pageId = pageIdOverride || await fetchPageId(accessToken, adAccountId);
    if (!pageId) {
      throw new Error("No Facebook Page found. Connect a Facebook Page to your ad account before pushing ads.");
    }

    // Create campaign PAUSED
    const metaObjective = toPlatformObjective(planData.objective, "meta");
    const campaign = await createCampaign(accessToken, adAccountId, {
      name: campaignName, objective: metaObjective, status: "PAUSED",
    });
    metaCampaignId = campaign.id;

    const { optimizationGoal, billingEvent, promotedObject } = resolveOptimization(planData, pixelId);

    // Create ad sets (ABO — budget on each ad set)
    const adSets = planData.ad_sets || [];
    const isLifetime = planData.budget_period === "lifetime" || planData.budget_period === "total";

    for (const adSet of adSets) {
      const geoCountries = adSet.targeting?.countries?.length ? adSet.targeting.countries : ["US"];
      const targeting = { geo_locations: { countries: geoCountries } };
      if (adSet.targeting?.regions?.length) targeting.geo_locations.regions = adSet.targeting.regions;

      const params = {
        name: adSet.name, campaignId: metaCampaignId, targeting, status: "PAUSED",
        optimizationGoal, billingEvent,
      };
      if (isLifetime) {
        params.lifetimeBudget = Math.round(planData.budget_cents * (adSet.budget_split_pct || 100) / 100);
        if (planData.schedule?.start_date) params.startTime = new Date(planData.schedule.start_date).toISOString();
        if (planData.schedule?.end_date) params.endTime = new Date(planData.schedule.end_date).toISOString();
      } else {
        params.dailyBudget = adSet.budget_cents;
      }
      if (promotedObject) params.promotedObject = promotedObject;

      const metaAdSet = await createAdSet(accessToken, adAccountId, params);
      metaAdSetIds.push(metaAdSet.id);
    }

    // Create creatives + ads
    const ctaType = defaultCta(planData.objective);
    const expMap = Object.fromEntries(experiments.map((e) => [e.id, e]));
    const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");

    for (const ad of readyAds) {
      const exp = expMap[ad.experiment_id] || {};
      const angleId = exp.angle_id || "";
      const message = (Array.isArray(exp.primary_text) ? exp.primary_text[0] : "") || (Array.isArray(exp.hooks) ? exp.hooks[0] : "") || "";
      const headline = (Array.isArray(exp.headlines) ? exp.headlines[0] : "") || ad.title || campaignName;
      const adLinkUrl = appendUtms(landingPageUrl, campaignName, angleId);

      const creative = await createCreative(accessToken, adAccountId, {
        name: `${campaignName} — ${angleId || "Creative"} — ${ad.id.slice(0, 8)}`,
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

      // Create one ad per ad set using this creative
      for (const adSetId of metaAdSetIds) {
        const metaAd = await createAd(accessToken, adAccountId, {
          name: `${headline} — ${angleId || "Ad"}`,
          adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
        });
        createdAds.push({ generatedAdId: ad.id, metaAdId: metaAd.id });
      }
    }

    // Campaign stays PAUSED — user activates manually in Ads Manager or via a "Go Live" action.
    // This prevents accidental spend during testing and lets the user inspect everything first.

    return { success: true, metaCampaignId, adSetIds: metaAdSetIds, createdAds, status: "PAUSED" };
  } catch (err) {
    // Archive partially-created campaign to prevent orphaned objects on Meta
    if (metaCampaignId) {
      try { await archiveCampaign(accessToken, metaCampaignId); }
      catch (cleanupErr) { console.error("[pushPlanToMeta] Cleanup failed:", cleanupErr.message); }
    }
    throw err;
  }
}
