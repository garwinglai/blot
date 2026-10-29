/**
 * Push a campaign plan to Meta — supports multi-campaign structures.
 *
 * Phase 4B: handles DCO (asset_feed_spec), CBO (campaign-level budget),
 * ABO (ad-set-level budget), and multi-campaign ABO+CBO plans.
 *
 * All objects created PAUSED. On failure, partially-created campaigns archived.
 */

import { objectiveCta } from "@/lib/ads/creative/objectiveCta";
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
import { toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { buildAssetFeedSpec } from "@/services/meta/ads/buildAssetFeedSpec";
import { buildPlacementCustomizedSpec } from "@/services/meta/ads/placementCustomization";
import { buildTextRotationSpec } from "@/services/meta/ads/textRotation";
import { resolveTextPlacement } from "@/lib/ads/creative/textPlacement";
import { resolveSpecialAdCategories, normalizeSpecialAdCategories } from "@/lib/ads/business/specialAdCategories";
import { enforceSpecialCategoryTargeting, withoutLookalikes, specialCategoryCountries } from "@/lib/ads/meta/specialCategoryTargeting";
import { fetchPageInstagram } from "@/services/meta/pages";
import { resolveUsStateRegionKeys } from "@/services/meta/geo/resolveRegionKeys";
import { resolveCityKeys } from "@/services/meta/geo/resolveCityKeys";
import { noopPushLog } from "./pushLogger";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { getAdSetDestination, getAdSetLeadFormId } from "@/lib/ads/plan/adSetAccessors";
import { PLACEMENT_PLATFORMS, PLACEMENT_POSITIONS } from "@/lib/ads/plan/adSetEditTransforms";
import { adPageLink } from "@/lib/ads/plan/pageLinkRule";
import { normalizeWebUrl } from "@/lib/utils/webUrl";
import { isUnresolvedAudience } from "@/lib/ads/business/retentionAudience";
import { getOrCreateWebsiteAudience } from "@/services/meta/customAudiences";
// The optimization resolver lives in lib so the REVIEW step can run the very
// same function. See resolveOptimization.js for why a second, mirrored copy is
// the thing that broke a launch.
import { resolveOptimization, resolveAdSetOptimization } from "@/lib/ads/plan/resolveOptimization";
import { angleLabelFromId, buildAdNames, buildAdSetName } from "@/lib/ads/plan/naming";
import { buildUrlTags } from "@/lib/ads/plan/trackingParams";
import { attributionSpec } from "@/lib/ads/plan/attributionPresets";
import { effectiveAdSetSchedule } from "@/lib/ads/plan/scheduleSummary";
import { normalizeBudgetSchedules } from "@/lib/ads/plan/budgetSchedules";
import { createBudgetSchedules } from "@/services/meta/budgetSchedules";

/** Meta's Lead Ads guide: on a form ad's link_data, "the value associated with the link field can only be https://fb.me/". */
const LEAD_AD_LINK = "https://fb.me/";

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
 *
 * The Graph call itself lives in services/meta/pages so the settings page, which
 * needs the @username off the same node, cannot drift from what the push reads.
 */
export async function fetchInstagramUserId(accessToken, pageId) {
  const ig = await fetchPageInstagram(accessToken, pageId);
  return ig?.id || null;
}

// Re-exported so existing callers and tests that reach for these through push.js
// keep working. The definitions live in lib/ads/plan/resolveOptimization.js.
export { resolveOptimization, resolveAdSetOptimization };


/**
 * The campaign's tracking parameters (UTMs) as a Meta `url_tags` string.
 * `urlParams` is the plan's editable template (null → Blot's default four
 * UTMs); {campaign} / {ad} resolve to the campaign name and this ad's angle id.
 *
 * ⚠️ THESE USED TO BE APPENDED TO THE LINK. That tracked fine, but it left the
 * Ads Manager URL-parameters panel empty, so the tags read as missing to anyone
 * checking the ad — and a tag typed into that panel later would ride on TOP of
 * a link that already carried its own. One field, one place.
 *
 * ⚠️ utm_content NO LONGER CARRIES THE ANGLE. It resolves to Meta's `{{ad.id}}`
 * macro, which Meta substitutes per Ad object at render. The angle could not
 * identify an ad — several ads share one — and it could not tell a prospecting
 * ad from the same creative running in a retention set. See trackingParams.js.
 */
function utmTags(campaignName, urlParams = null) {
  return buildUrlTags(urlParams, { campaignName });
}

/**
 * Push plan to Meta — supports multi-campaign structures (Phase 4B).
 *
 * @returns {{
 *   campaignResults: Array<{ metaCampaignId, campaignRole, campaignEntityId, adSetIds,
 *     createdAds: Array<{ generatedAdId, metaAdId, metaAdSetId, metaCreativeId, name, mediaAdIds }> }>,
 *   status: "PAUSED"
 * }}
 */
export async function pushPlanToMeta({
  accessToken, adAccountId, planData, campaignName,
  experiments, generatedAds, pixelId,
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
  // The owner's IANA zone, so an ad's launch date in its name is their calendar
  // day and not the server's UTC one.
  timeZone = null,
}) {
  const createdCampaignIds = []; // track for cleanup on failure
  // One launch moment for the whole push, so every ad in it carries the same date.
  const launchedAt = new Date();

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

    // toMetaObjective, NOT toPlatformObjective: the latter is a Blot→Meta table
    // whose miss case returns OUTCOME_LEADS, so a plan carrying Meta form would
    // have launched a Sales campaign as Leads. This one accepts either spelling.
    const metaObjective = toMetaObjective(planData.objective);
    const ctaType = objectiveCta(planData.objective);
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
        experiments, generatedAds,
        defensiveExclusionAudienceId, log, launchedAt, timeZone,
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
  experiments, generatedAds,
  defensiveExclusionAudienceId, log = noopPushLog, launchedAt, timeZone,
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
  //
  // ⚠️ AN EMPTY ARRAY IS NOT A DECLARATION OF "NONE" UNLESS THE OWNER SAID SO.
  // Most industries derive to [], so treating a stored [] as a decision would
  // mean a brand kit that later became Housing pushes with no declaration — an
  // account-level compliance problem, silently. Only the explicit
  // `special_ad_categories_declared` flag, written when the owner edits the
  // field, is allowed to send an empty list.
  // In Meta's current values: a plan saved with the retired CREDIT, or with a value Meta
  // never took, fails the whole campaign create.
  const campaignSac = normalizeSpecialAdCategories(campaignEntry.special_ad_categories_declared
    ? (campaignEntry.special_ad_categories || [])
    : (campaignEntry.special_ad_categories?.length
      ? campaignEntry.special_ad_categories
      : specialAdCategories));
  const campaignParams = {
    name: label, objective: metaObjective, status: "PAUSED", specialAdCategories: campaignSac,
    // Meta requires the countries a declared category applies in, alongside it.
    ...(campaignSac.length && { specialAdCategoryCountry: specialCategoryCountries(campaignEntry.ad_sets) }),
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
  /**
   * ⚠️ ONE BID DECISION, TWO PLACES META TAKES IT. Under CBO it belongs on the
   * campaign; under ABO it belongs on every ad set — the Marketing API is
   * explicit: "If you enable campaign budget optimization, you should set
   * bid_strategy at the parent campaign level."
   *
   * ABO USED TO DROP IT ENTIRELY. The ad sets went out with no bid strategy, so
   * a cost cap the owner set in campaign settings never reached Meta and every
   * ad set launched on highest volume — spending the budget at whatever the
   * auction charged, which is the opposite of what a cap is for.
   */
  const bidStrategy = campaignEntry.bid_strategy
    || planData.campaign?.bid_strategy
    || planData.bid_strategy
    || "LOWEST_COST_WITHOUT_CAP";
  const bid = {
    strategy: bidStrategy,
    isCap: bidStrategy === "COST_CAP"
      || bidStrategy === "LOWEST_COST_WITH_BID_CAP"
      || bidStrategy === "BID_CAP"
      || bidStrategy === "TARGET_COST",
    amountCents: campaignEntry.bid_amount_cents ?? planData.campaign?.bid_amount_cents ?? null,
  };

  // CBO: budget on campaign level
  if (isCBO) {
    if (isLifetime) {
      campaignParams.lifetimeBudget = Math.round(planData.budget_cents * (campaignEntry.budget_pct || 100) / 100);
      /**
       * ⚠️ NO start_time/stop_time HERE, AND THAT IS NOT AN OMISSION. Meta's docs: "At the
       * campaign level, start_time is a read only field. You can setup start_time at the ad
       * set level" — the campaign's dates are a merge of its ad sets'. Sending them was
       * accepted and dropped, and it read as the place the flight was decided, which is how
       * the live editor came to write a field Meta ignores. The ad set loop below sends the
       * real thing.
       */
    } else {
      campaignParams.dailyBudget = campaignEntry.budget_cents;
    }
    // CBO REQUIRES the bid strategy at the campaign level. Always set it
    // explicitly — leaving it off makes Meta inherit the ad account default,
    // which may be a cap strategy that then rejects ad set creation with "Bid
    // Amount Required" (subcode 1815857).
    campaignParams.bidStrategy = bid.strategy;
    if (bid.isCap && bid.amountCents != null) campaignParams.bidAmount = bid.amountCents;
  } else {
    // ABO: the budgets live on the ad sets, so Meta needs an answer to budget
    // sharing on the campaign create — each ad set may lend up to 20% of its
    // daily budget to a sibling that is doing better. Required from v24.0
    // whenever the budget sits at the ad set; the plan decides, defaulting to
    // no, which is what "each ad set holds its own budget" means.
    campaignParams.adsetBudgetSharing = Boolean(
      campaignEntry.adset_budget_sharing ?? planData.adset_budget_sharing,
    );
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

  /**
   * Booked budget increases (Meta's high demand periods), on whichever object holds the
   * budget — the campaign under CBO, each ad set under ABO (see the ad set loop).
   *
   * ⚠️ IT CANNOT FAIL THE LAUNCH. The campaign exists by now, and createBudgetSchedules
   * collects rejections rather than throwing, so a bad Black Friday window is logged and the
   * working campaign still lands. Throwing here would hit the archive-and-rethrow below and
   * destroy a live campaign over a scheduled bump.
   */
  if (isCBO) {
    const periods = normalizeBudgetSchedules(planData.budget_schedules);
    if (periods.length) {
      const { created, failed } = await createBudgetSchedules(accessToken, metaCampaignId, periods);
      log("budget_schedules_created", { level: "campaign", created: created.length, failed: failed.length, errors: failed.map((f) => f.error) });
    }
  }

  // From this point on we own a real Meta campaign. If anything below
  // throws, archive it locally before re-throwing — otherwise the outer
  // cleanup loop never sees this id (it only tracks completed campaigns)
  // and the user gets stranded with a paused-but-broken draft on Meta.
  try {
    return await pushAdSetsAndAds({
      accessToken, adAccountId, pageId, igUserId, campaignEntry, planData,
      pixelId, ctaType, isLifetime, isCBO, isDCO, bid, metaCampaignId, label,
      experiments, generatedAds,
      defensiveExclusionAudienceId, log, launchedAt, timeZone, specialAdCategories: campaignSac,
    });
  } catch (innerErr) {
    log("campaign_orphan_archive", { metaCampaignId, reason: innerErr.message });
    try { await archiveCampaign(accessToken, metaCampaignId); }
    catch (cleanupErr) { console.error("[pushSingleCampaign] orphan archive failed:", cleanupErr.message); }
    throw innerErr;
  }
}


/**
 * Turn every declared-but-uncreated audience in a targeting list into a real one.
 *
 * See the call site for why creation happens here and not at plan time.
 */
async function resolveUnresolvedAudiences(entries, { accessToken, adAccountId }) {
  if (!entries.some(isUnresolvedAudience)) return entries;

  const out = [];
  for (const entry of entries) {
    if (!isUnresolvedAudience(entry)) {
      out.push(entry);
      continue;
    }
    try {
      const { audienceId } = await getOrCreateWebsiteAudience(accessToken, adAccountId, {
        pixelId: entry.pixel_id,
        retentionDays: entry.retention_days || 30,
      });
      out.push({ id: audienceId, name: entry.label, role: "website_visitors" });
    } catch (err) {
      console.warn("[push] website audience could not be created, dropping it:", err?.message || err);
    }
  }
  return out;
}

async function pushAdSetsAndAds({
  accessToken, adAccountId, pageId, igUserId, campaignEntry, planData,
  pixelId, ctaType, isLifetime, isCBO, isDCO, bid, metaCampaignId, label,
  experiments, generatedAds,
  defensiveExclusionAudienceId, log = noopPushLog, launchedAt, timeZone, specialAdCategories = [],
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
    // Named from the ad set as it launches, so an edit made after the plan was built is in the name.
    const adSetName = buildAdSetName(adSet, { planData });
    // Geo targeting uses exactly ONE Meta location type per ad set (they're
    // mutually exclusive in our UI — Near my business / Nationwide / Specific
    // states / Multiple countries):
    //   - custom_locations: radius targeting around a lat/lng (local businesses)
    //   - regions: specific US states, as resolved Meta region keys
    //   - countries: nationwide or multi-country (the default)
    let targeting = { geo_locations: {} };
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

    /**
     * Age + gender are per-ad-set targeting.
     *
     * ⚠️ ADVANTAGE+ AUDIENCE HAS EXACTLY ONE AGE CONTROL: A MINIMUM, CAPPED AT
     * 25. The maximum and the gender are suggestions it delivers past, so
     * sending them there would launch a narrowing the settings page does not
     * show — the page only offers a minimum in that mode. Plans built before
     * this (and by the LLM builders) can still carry a stale range, so the
     * filter lives HERE, at the one door to Meta, rather than only in the
     * editor. With Advantage+ off, all three are hard and go as they are.
     */
    const advantageOn = t.advantage_audience !== false;
    if (typeof t.age_min === "number") {
      targeting.age_min = advantageOn ? Math.min(25, t.age_min) : t.age_min;
    }
    if (typeof t.age_max === "number" && !advantageOn) targeting.age_max = t.age_max;
    if (Array.isArray(t.genders) && t.genders.length && !advantageOn) targeting.genders = t.genders;

    // Placements. No publisher_platforms = Advantage+ Placements (automatic) —
    // Meta's default and recommendation, so we omit it and let Meta deliver
    // everywhere. A non-empty list = manual restriction to the chosen platforms;
    // we leave positions unset so Meta uses all valid positions for each.
    if (Array.isArray(t.publisher_platforms) && t.publisher_platforms.length) {
      targeting.publisher_platforms = t.publisher_platforms;
      // ⚠️ FILTERED AGAINST META'S CURRENT ENUM, because a plan stored months ago
      // can name a position Meta has since retired (messenger_home, the old
      // "Inbox") and one bad value fails the whole ad set create. Dropping it
      // widens that platform to all its positions, which is the safe direction.
      for (const platform of PLACEMENT_PLATFORMS) {
        const key = `${platform}_positions`;
        const valid = (PLACEMENT_POSITIONS[platform] || []).map((o) => o.key);
        const sent = Array.isArray(t[key]) ? t[key].filter((k) => valid.includes(k)) : [];
        if (sent.length) targeting[key] = sent;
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

    // Meta's rules under Housing, Employment or Financial Products and Services: 18-65+,
    // no gender, no interests, a 15-mile radius. See specialCategoryTargeting.js.
    const enforced = enforceSpecialCategoryTargeting(targeting, specialAdCategories);
    if (enforced.changed.length) log("special_category_targeting_enforced", { adSetName, changed: enforced.changed });
    targeting = enforced.targeting;

    // Pull planned exclusions + Advantage+ Audience flag from plan_data. The
    // strategist sets these on each ad_set's targeting object; createAdSet
    // (adsets/write.js) merges them into the Meta API call.
    const plannedExclusions = Array.isArray(adSet.targeting?.excluded_custom_audiences)
      ? [...adSet.targeting.excluded_custom_audiences]
      : [];

    // Custom audiences to INCLUDE (target) — lookalikes for prospecting, the
    // customer list itself for retargeting. Push mirror of the exclude path.
    /**
     * ## ⚠️ AN AUDIENCE THE PLAN ASKED FOR AND NOBODY HAS CREATED YET
     *
     * A retention ad set with no uploaded customer list carries a SENTINEL naming the
     * pixel to build a website audience from, not an id. The timing is the point:
     * creating a custom audience writes to the owner's ad account, and this product does
     * not make changes like that before approval. The plan declares the intent, the owner
     * approves the plan, and this — the push, which is the approved action — creates it.
     *
     * ⚠️ A FAILURE HERE DROPS THE AUDIENCE, IT DOES NOT FAIL THE PUSH. An ad set that
     * cannot resolve its retargeting audience would otherwise take the whole campaign
     * down at the last step, after the creative is paid for. Dropping it leaves an
     * unfiltered ad set, which is why the entry is removed rather than left empty.
     */
    const includedAudiences = await resolveUnresolvedAudiences(
      withoutLookalikes(Array.isArray(adSet.targeting?.custom_audiences) ? adSet.targeting.custom_audiences : [], specialAdCategories),
      { accessToken, adAccountId },
    );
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

    // Advantage+ Audience expansion at the ad set level, as a three-way: true opts in,
    // false opts out on the wire (an interest-bound audience only binds with expansion
    // off), and undefined leaves the flag unsent so the account default stands.
    const wantsAdvantageAudience = typeof adSet.targeting?.advantage_audience === "boolean"
      ? adSet.targeting.advantage_audience
      : undefined;

    // Destination is per-ad-set: resolve THIS ad set's optimization + form/url.
    // A single consolidated ad set with no override resolves identically to the
    // old plan-level values (see resolveAdSetOptimization parity tests), so
    // existing plans push byte-for-byte the same. Pre-flight already validated
    // every set, so this can't throw here after the campaign is live.
    const {
      optimizationGoal, billingEvent, promotedObject, destinationType, leadFormId,
    } = resolveAdSetOptimization(planData, adSet, { pixelId, pageId });

    const params = {
      name: adSetName, campaignId: metaCampaignId, targeting, status: "PAUSED",
      optimizationGoal, billingEvent, destinationType,
      advantageAudience: wantsAdvantageAudience,
      excludedCustomAudiences: plannedExclusions,
      customAudiences: includedAudiences,
      // CBO: the campaign owns the bid strategy — pass null so the ad set
      // doesn't send a conflicting one. ABO: the ad set IS where Meta takes it.
      bidStrategy: isCBO ? null : bid.strategy,
      ...(!isCBO && bid.isCap && bid.amountCents != null ? { bidAmount: bid.amountCents } : {}),
    };

    // ABO: budget on ad sets. CBO: no budget on ad sets (campaign controls it).
    if (!isCBO) {
      // The ad set's OWN amount wins in both cadences — it is what the budget
      // panel writes and what the owner typed. The split is the fallback for
      // plans built before the amounts existed; without it Meta rejects with
      // subcode 1487061 "Missing Daily Budget".
      const own = typeof adSet.budget_cents === "number" && adSet.budget_cents > 0 ? adSet.budget_cents : 0;
      if (isLifetime) {
        params.lifetimeBudget = own || Math.round(planData.budget_cents * (campaignEntry.budget_pct || 100) / 100 * (adSet.budget_split_pct || 100) / 100);
        if (!params.lifetimeBudget || params.lifetimeBudget <= 0) {
          throw new Error(
            `Lifetime budget is $0 for ad set "${adSetName}". Set a budget for every ad set in the plan before launching.`,
          );
        }
      } else {
        if (own) {
          params.dailyBudget = own;
        } else {
          // ⚠️ A MISSING SPLIT IS AN EVEN SHARE, NEVER THE WHOLE BUDGET. Falling
          // back to 100% gave EVERY set with no split the campaign's full daily
          // amount, so a two-ad-set plan launched at double the spend the owner
          // approved. One ad set divides by one and is unchanged.
          const planDailyCents = planData.daily_budget_cents || planData.budget_cents || 0;
          const campPct = campaignEntry.budget_pct || 100;
          const setPct = Number(adSet.budget_split_pct) > 0
            ? Number(adSet.budget_split_pct)
            : 100 / (adSets.length || 1);
          params.dailyBudget = Math.round((planDailyCents * campPct * setPct) / 10000);
        }
        if (!params.dailyBudget || params.dailyBudget <= 0) {
          throw new Error(
            `Daily budget is $0 for ad set "${adSetName}". Set a daily budget in the plan before launching.`,
          );
        }
      }
    } else {
      // CBO: the ad set has no budget, but it may have a floor and a ceiling on
      // what the campaign is allowed to hand it. Meta only accepts these while
      // the campaign holds the budget — "to use this field, daily budget must be
      // specified in the Campaign" — which is why they are the CBO counterpart
      // to an ABO amount rather than an extra alongside one.
      if (Number(adSet.daily_min_spend_target_cents) > 0) {
        params.dailyMinSpendTarget = Math.round(adSet.daily_min_spend_target_cents);
      }
      if (Number(adSet.daily_spend_cap_cents) > 0) {
        params.dailySpendCap = Math.round(adSet.daily_spend_cap_cents);
      }
    }

    // Attribution window — only valid on a conversion ad set (OFFSITE_CONVERSIONS, or VALUE
    // when the goal is the worth of those conversions rather than their count); Meta rejects
    // it elsewhere. Only send when the user picked a non-default window (unset = Meta's
    // default, which is the same 7d-click/1d-view).
    //
    // ⚠️ AND NOT AT ALL UNDER INCREMENTAL ATTRIBUTION. That model replaces the window with a
    // holdout comparison, so a window sent alongside it is a rule Meta is not applying — the
    // settings page shows the same thing, as a record rather than a picker.
    const isConversionGoal = optimizationGoal === "OFFSITE_CONVERSIONS" || optimizationGoal === "VALUE";
    if (isConversionGoal && adSet.attribution_window && !adSet.incremental_attribution) {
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

    // ⚠️ THE AD SET'S OWN FLIGHT, FALLING BACK TO THE PLAN'S. Meta keeps start and end on
    // the ad set — the campaign's copy is a read-only merge of them — so this is the write
    // that actually decides when anything runs. An ad set with no dates of its own takes the
    // plan's, which is every campaign built before the field moved.
    const adSetFlight = effectiveAdSetSchedule(planData, adSet);
    if (adSetFlight?.start_date) params.startTime = new Date(adSetFlight.start_date).toISOString();
    if (adSetFlight?.end_date) params.endTime = new Date(adSetFlight.end_date).toISOString();

    // Incremental attribution: Meta holds back a group who never see the ad and credits only
    // the difference. Only sent when it was turned on — absent means Meta's standard model.
    if (adSet.incremental_attribution) params.isIncrementalAttribution = true;

    // promotedObject is resolved per ad set (the SALES per-ad-set conversion
    // event and the LEADS form/pixel promoted object are both folded into
    // resolveAdSetOptimization). Null for upper-funnel — skip when absent.
    if (promotedObject) params.promotedObject = promotedObject;
    log("adset_create_start", {
      metaCampaignId, name: adSetName, destinationType: destinationType || null,
      dailyBudgetCents: params.dailyBudget || null,
      lifetimeBudgetCents: params.lifetimeBudget || null,
      exclusions: plannedExclusions.length, advantageAudience: wantsAdvantageAudience,
    });
    const metaAdSet = await createAdSet(accessToken, adAccountId, params);
    metaAdSetIds.push(metaAdSet.id);
    // Under ad set budgets the periods belong to the object that holds the money, so they
    // are booked here rather than on the campaign. Same non-fatal contract as above.
    if (!isCBO) {
      const periods = normalizeBudgetSchedules(adSet.budget_schedules);
      if (periods.length) {
        const { created, failed } = await createBudgetSchedules(accessToken, metaAdSet.id, periods);
        log("budget_schedules_created", { level: "adset", metaAdSetId: metaAdSet.id, created: created.length, failed: failed.length, errors: failed.map((f) => f.error) });
      }
    }
    adSetDestByMetaId[metaAdSet.id] = { leadFormId, destinationType };
    log("adset_created", { metaAdSetId: metaAdSet.id, name: adSetName });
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
      || { leadFormId: null, destinationType: undefined };
    if (isDCO) {
      await pushDcoCreatives({
        accessToken, adAccountId, pageId, igUserId, metaAdSetIds,
        generatedAds, experiments, ctaType, adSetDestByMetaId, label,
        urlParams: planData?.tracking?.url_params || null,
        createdAds, log,
      });
    } else {
      await pushFixedCreatives({
        accessToken, adAccountId, pageId, igUserId, metaAdSetIds, adSetIdLocalToMeta,
        generatedAds, experiments, ctaType, adSetDestByMetaId, defaultDest, label,
        launchedAt, timeZone,
        urlParams: planData?.tracking?.url_params || null,
        // Meta's "Optimize text per person". The plan carries WHO decided and
        // WHY, not just a bit, because the owner's word and Blot's call are
        // honoured differently — see lib/ads/creative/textPlacement.js.
        textPlacement: planData?.creative_settings?.text_placement || null,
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
      name: buildAdSetName(adSet, { planData }),
      audience_type: adSet.audience_type || null,
      meta_adset_id: metaAdSetIds[i] || null,
    })),
    createdAds,
  };
}

/** Create DCO creative with asset_feed_spec and attach to ad sets. */
async function pushDcoCreatives({
  accessToken, adAccountId, pageId, igUserId, metaAdSetIds,
  generatedAds, experiments, ctaType, adSetDestByMetaId, label,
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

  // TODO(per-ad-destination): fixed creatives send each ad to its own Destination
  // (metadata.landing_url). DCO still uses the product page for every component.
  // DCO's link_urls accepts multiple website_url entries, but Meta's
  // component-rotation semantics need verification before we ship
  // mixed-destination DCO ads.
  // Tracking (UTMs) for the shared DCO creative. Components rotate, so there's
  // no single ad angle — the {ad}/utm_content row resolves empty and drops,
  // leaving the campaign-level tags (source/medium/campaign).
  const dcoUrlTags = utmTags(label, urlParams);
  const { assetFeedSpec, objectStorySpec } = buildAssetFeedSpec({
    generatedAds: readyAds,
    experiments,
    // One link for the shared creative: the first ad's Destination.
    landingPageUrl: normalizeWebUrl(readyAds.map((a) => adPageLink({ landing_url: a.metadata?.landing_url })).find(Boolean)) || null,
    ctaType,
    pageId,
  });
  // Give IG placements an identity (DCO serves across IG too). Harmless when null.
  if (igUserId) objectStorySpec.instagram_user_id = igUserId;

  const creative = await createCreative(accessToken, adAccountId, {
    name: `${label} — DCO Creative`,
    objectStorySpec,
    assetFeedSpec,
    urlTags: dcoUrlTags,
  });
  log("dco_creative_created", { creativeId: creative.id, components: readyAds.length });

  for (const adSetId of metaAdSetIds) {
    const metaAd = await createAd(accessToken, adAccountId, {
      name: `${label} — DCO Ad`,
      adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
    });
    log("ad_created", { metaAdId: metaAd.id, metaAdSetId: adSetId, mode: "dco" });
    // DCO: one Meta ad contains all components. Map first generated ad for tracking.
    // `mediaAdIds` is every component whose picture rides this ad — the AI-media
    // declaration is about the FILES, and one AI component makes the ad carry AI.
    if (readyAds.length > 0) {
      createdAds.push({
        generatedAdId: readyAds[0].id,
        metaAdId: metaAd.id,
        metaAdSetId: adSetId,
        metaCreativeId: creative.id,
        name: `${label} — DCO Ad`,
        mediaAdIds: readyAds.map((a) => a.id),
      });
    }
  }
}

/** The shape buildAdName reads, from a launch row (pushRows.buildPushRows). */
function namingShape(ad, angleId) {
  const m = ad.metadata || {};
  const cards = Array.isArray(m.cards) ? m.cards : [];
  return {
    ad_index: m.ad_index ?? 0,
    name_override: m.name_override || null,
    angle: {
      angle_strategy: m.angle_key_source === "angle_strategy" ? m.angle_key : null,
      label: m.angle_label || angleLabelFromId(angleId),
    },
    media_type: m.media_type === "carousel" && cards.length >= 2
      ? "carousel"
      : m.media_type === "video" ? "video" : "image",
  };
}

/**
 * Every launching ad's name, decided together.
 *
 * ⚠️ NAMED OVER THE SET, NOT ONE AT A TIME. Angle, format and launch date are
 * all shared inside an angle, so naming each ad alone gives two ads in an angle
 * the same name — and Meta accepts duplicates, so the owner finds out by seeing
 * two identical rows in Ads Manager. buildAdNames breaks the ties.
 */
function launchAdNames(readyAds, expMap, { launchedAt, timeZone }) {
  const shaped = readyAds.map((ad) => namingShape(ad, expMap[ad.experiment_id]?.angle_id || ""));
  return buildAdNames(shaped, { date: launchedAt, timeZone });
}

/** Create fixed creatives (one per generated ad) and attach to ad sets. */
async function pushFixedCreatives({
  accessToken, adAccountId, pageId, igUserId, metaAdSetIds, adSetIdLocalToMeta,
  generatedAds, experiments, ctaType, adSetDestByMetaId, defaultDest, label,
  launchedAt = new Date(), timeZone = null,
  urlParams = null,
  textPlacement = null,
  createdAds, log = noopPushLog,
}) {
  const expMap = Object.fromEntries(experiments.map((e) => [e.id, e]));
  const readyAds = generatedAds.filter((ad) => ad.image_url && ad.status !== "failed");
  // Names are decided for the whole batch up front, because uniqueness is a
  // property of the set — see launchAdNames.
  const adNames = launchAdNames(readyAds, expMap, { launchedAt, timeZone });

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
    const asText = (v) => (typeof v === "string" ? v : (v?.text || ""));
    const pickText = (arr, idx = 0) => asText(Array.isArray(arr) ? arr[idx] : null);
    /**
     * EVERY wording, not just the first.
     *
     * ⚠️ THIS READ INDEX 0 AND THREW THE REST AWAY. Meta accepts 5 bodies and 5
     * titles per ad and chooses between them for each person who sees it, and
     * the arrays feeding this line have carried multiple wordings since
     * 2026-08-19. Reading [0] meant Blot generated them, stored them, showed
     * them on the approval card the owner signed, and then shipped one.
     */
    const allText = (arr) => (Array.isArray(arr) ? arr.map(asText).filter(Boolean) : []);
    const firstNonEmpty = (...lists) => lists.find((l) => l.length) || [];
    const messages = firstNonEmpty(allText(exp.primary_text), allText(exp.hooks));
    const headlines = firstNonEmpty(allText(exp.headlines), [ad.title, label].filter(Boolean));
    // The lead wording — what the single-story paths (video, carousel) and every
    // log line use. Always the one the owner approved.
    const message = messages[0] || "";
    const headline = headlines[0] || "";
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
    // The bare destination. Its UTMs ride on the creative's url_tags below, so
    // the link stays clean and the Ads Manager URL-parameters panel is the one
    // place the tags live. It is the ad's Destination field and nothing else. An
    // Instant Form ad with no page carries Meta's lead-ad link, the value Meta
    // documents for link_data on a form ad. Anything else with no link runs
    // without one (the launch check already stopped any ad that needs one).
    const pageLink = normalizeWebUrl(adPageLink({ landing_url: ad.metadata?.landing_url }));
    const adLinkUrl = pageLink || (adLeadFormId ? LEAD_AD_LINK : null);
    const adUrlTags = utmTags(label, urlParams);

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
    // Cards ride the launch row's metadata.cards (pushRows). We
    // branch BEFORE any single-image spec so a carousel never falls through to
    // buildLinkAdSpec and drops its extra cards. Instant-form carousels aren't
    // supported yet (a lead ad set needs the form on the CTA) — such an ad set
    // ships fixed single-image lead ads, so this stays a website/shop format.
    const isCarousel =
      ad.metadata?.media_type === "carousel" && Array.isArray(ad.metadata?.cards) && ad.metadata.cards.length >= 2;
    const isVideo = ad.metadata?.media_type === "video";
    const adName = adNames.get(ad.metadata?.ad_index ?? 0);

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
        name: adName,
        objectStorySpec,
        urlTags: adUrlTags,
      });
      log("creative_created", { creativeId: creative.id, generatedAdId: ad.id, mode: "video" });
    } else if (isCarousel) {
      // Upload each card's image to a durable hash, preserving card order. A
      // card's own landing_url wins over the ad's Destination; every card link
      // carries the ad's UTMs.
      const resolvedCards = [];
      for (const card of ad.metadata.cards) {
        if (!card?.image_url) continue;
        const imageHash =
          card.image_hash || (await uploadAdImage(accessToken, adAccountId, await fetchImageBytes(card.image_url)));
        resolvedCards.push({
          imageHash,
          headline: card.headline || headline,
          description: card.description || undefined,
          link: normalizeWebUrl(card.landing_url) || adLinkUrl,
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
        name: adName,
        objectStorySpec,
        // One creative, several card links — Meta tags whichever card is clicked.
        urlTags: adUrlTags,
      });
      log("creative_created", { creativeId: creative.id, generatedAdId: ad.id, mode: "carousel", cards: resolvedCards.length });
    } else {
      /**
       * ⚠️ THE WORDINGS AND THE PER-PLACEMENT CROPS CANNOT BOTH SHIP. Meta refuses
       * the creative outright when an asset_feed_spec carries several bodies AND
       * `asset_customization_rules`: "Multiple bodies assets can not be applied to
       * rule #0". Verified against a live account, not inferred.
       *
       * The wordings win when there are any. They were written for this ad,
       * reviewed on the approval card and signed off by the owner; the extra
       * ratios are produced automatically and Meta's own crop covers that case
       * passably. Shipping copy a human approved beats shipping an automatic crop.
       *
       * An Instant Form ad takes neither: the form rides on the CTA, which
       * asset_feed_spec does not thread yet, and a dropped form is worse than
       * either feature.
       */
      // Meta's "Optimize text per person" swaps copy BETWEEN slots (a headline
      // shown as primary text), which is a different thing from rotating the
      // wordings. Decided per ad from THIS ad's copy, because the thing that
      // makes the swap safe or not is how long its lines are.
      const placement = resolveTextPlacement({
        // ⚠️ MOST SPECIFIC WINS. The owner ruled on THIS ad from the ad page, so
        // that beats whatever the plan says for the campaign.
        placement: ad.metadata?.text_placement || textPlacement,
        messages,
        headlines,
      });
      // Both feed specs are link ads, so an ad with no link skips them for the
      // single-image spec, which runs it as a photo post.
      const rotationSpec = adLeadFormId || !adLinkUrl ? null : buildTextRotationSpec({
        imageHash: ad.metadata?.meta_image_hash,
        pageId,
        instagramUserId: igUserId,
        messages,
        headlines,
        descriptions: description,
        linkUrl: adLinkUrl,
        ctaType,
        optimizeTextPerPerson: placement.enrol,
      });
      const feedSpec = rotationSpec || (adLeadFormId || !adLinkUrl ? null : buildPlacementCustomizedSpec({
        variants: ad.metadata?.asset_variants,
        pageId,
        instagramUserId: igUserId,
        message,
        headline,
        description,
        linkUrl: adLinkUrl,
        ctaType,
      }));

      const creativeParams = feedSpec
        ? {
            name: adName,
            objectStorySpec: feedSpec.objectStorySpec,
            assetFeedSpec: feedSpec.assetFeedSpec,
            urlTags: adUrlTags,
            // Present only on the rotation path. Without it Meta stores every
            // wording and serves one.
            degreesOfFreedomSpec: feedSpec.degreesOfFreedomSpec || null,
          }
        : {
            name: adName,
            objectStorySpec: buildLinkAdSpec({
              pageId, igUserId, imageHash: ad.metadata?.meta_image_hash, imageUrl: ad.image_url, link: adLinkUrl,
              message, headline, description, ctaType, leadFormId: adLeadFormId,
              // What the ad PRINTS as its address. The click still goes to adLinkUrl.
              displayLink: ad.metadata?.display_link || null,
            }),
            urlTags: adUrlTags,
          };
      creative = await createCreative(accessToken, adAccountId, creativeParams);
      log("creative_created", {
        creativeId: creative.id,
        generatedAdId: ad.id,
        placementCustomized: Boolean(feedSpec?.assetFeedSpec?.asset_customization_rules),
        // Logged because "why is my ad only saying it one way" is otherwise
        // unanswerable after the fact — the counts here are what Meta received.
        // What Meta received vs what the ad carries. Any gap is a wording that
        // did not ship, and logging both is what makes that visible instead of
        // silent — the two features above are mutually exclusive, so a gap here
        // means the crops path won.
        mode: rotationSpec ? "text_rotation" : (feedSpec ? "placement_crops" : "single"),
        optimize_text_per_person: placement.enrol,
        // The reason, not just the bit — "why did Meta show my headline as the
        // body" needs an answer months after the push.
        text_placement_by: placement.decidedBy,
        text_placement_reason: placement.reason,
        bodies_sent: feedSpec ? feedSpec.assetFeedSpec.bodies.length : 1,
        titles_sent: feedSpec ? feedSpec.assetFeedSpec.titles.length : 1,
        wordings_on_ad: { bodies: messages.length, titles: headlines.length },
      });
    }

    for (const adSetId of targetMetaAdSetIds) {
      const metaAd = await createAd(accessToken, adAccountId, {
        name: adName,
        adsetId: adSetId, creativeId: creative.id, status: "PAUSED",
      });
      // `name` is what the owner will read in Ads Manager, so anything that asks
      // them to go find an ad there (the AI-media box) can name it exactly.
      createdAds.push({
        generatedAdId: ad.id, metaAdId: metaAd.id, metaAdSetId: adSetId, metaCreativeId: creative.id,
        name: adName, mediaAdIds: [ad.id],
      });
      log("ad_created", { metaAdId: metaAd.id, metaAdSetId: adSetId, generatedAdId: ad.id, mode: "fixed" });
    }
  }
}
