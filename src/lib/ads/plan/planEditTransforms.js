/**
 * Pure plan_data edit transforms — the single source of truth for turning a
 * single intent (set region, set objective, set optimization event, set AOV,
 * resize the test) into the exact plan_data partial the PATCH route merges.
 *
 * Shared by BOTH edit surfaces so chat edits and the manual brief editors
 * produce byte-identical writes:
 *   - The brief editors import these via planContextHelpers (re-export).
 *   - The chat apply bridge (applyPlanEdit) imports them directly.
 *
 * v5 plan_data carries up to three parallel ad-set trees (v4 flat `ad_sets`,
 * first-wave `audience.ad_sets`, strategist `campaigns[].ad_sets`). The PATCH
 * deep-merge overwrites arrays wholesale, so any per-ad-set edit must return
 * every tree that exists, fully rebuilt. fanOutAdSets handles that.
 */

import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { CLEARED_ON_EVENT_CHANGE } from "./optimizationEventLabels";
import { preservedLeadsEvent } from "./resolveOptimization";
import { getAdSets, adSetContainerPartial } from "./adSetAccessors";
import { optimizationEventOptions } from "./resolveOptimization";
import { normalizeToBlotObjective, toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { buildCampaignName } from "./naming";
import { normalizeBudgetSchedules } from "./budgetSchedules";

/**
 * Apply a per-ad-set transform across every ad-set structure on plan_data.
 */
export function fanOutAdSets(planData, transform) {
  const update = {};
  if (Array.isArray(planData.ad_sets)) {
    update.ad_sets = planData.ad_sets.map(transform);
  }
  if (Array.isArray(planData.audience?.ad_sets)) {
    update.audience = {
      ...(planData.audience || {}),
      ad_sets: planData.audience.ad_sets.map(transform),
    };
  }
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({
      ...c,
      ad_sets: Array.isArray(c.ad_sets) ? c.ad_sets.map(transform) : c.ad_sets,
    }));
  }
  return update;
}

function applyGeo(adSet, geo) {
  return {
    ...adSet,
    targeting: { ...(adSet?.targeting || {}), geo_locations: geo, geo_unresolved: false },
  };
}

/**
 * Build a partial plan_data update that sets every ad-set's geo_locations.
 */
export function buildRegionUpdate(planData, countryCode, regions = []) {
  const geo = { countries: [countryCode], regions, custom_locations: [] };
  // No label stored — the brief's Region row derives it from this targeting via
  // formatGeoSummary, so the edit is reflected without a copy that can drift.
  return fanOutAdSets(planData, (a) => applyGeo(a, geo));
}

/**
 * Convert a region intent (the campaign_defaults.geo.intent shape the
 * RegionPicker produces) into the normalized plan geo { countries, regions,
 * custom_locations }. Mirrors translateSavedGeoIntent (server, proposeCampaignPlan)
 * so chat-built and brief-edited plans land the same geo shape.
 */
export function intentToPlanGeo(intent) {
  const US = { countries: ["US"], regions: [], custom_locations: [] };
  if (!intent || typeof intent !== "object") return US;
  switch (intent.type) {
    case "local": {
      const a = intent.address || {};
      if (!(Number.isFinite(a.lat) && Number.isFinite(a.lng))) return US;
      const radius = Math.min(50, Math.max(1, Math.round(intent.radius || 25)));
      return {
        countries: [], regions: [],
        custom_locations: [{
          latitude: a.lat, longitude: a.lng, radius,
          distance_unit: intent.unit === "kilometer" ? "kilometer" : "mile",
        }],
      };
    }
    case "states":
      return { countries: [], regions: Array.isArray(intent.states) ? intent.states : [], custom_locations: [] };
    case "countries":
      return {
        countries: Array.isArray(intent.countries) && intent.countries.length ? intent.countries : ["US"],
        regions: [], custom_locations: [],
      };
    case "nationwide":
    default:
      return { countries: [intent.country || "US"], regions: [], custom_locations: [] };
  }
}

// Write geo onto an ad set in BOTH the flat shape push.js + translateAdSet read
// AND the nested geo_locations shape display readers use, so they never disagree.
// `localAddress` (a local radius's structured street address) rides along as a
// targeting sibling — see buildGeoUpdate for why.
function applyGeoFull(adSet, geo, localAddress) {
  const flat = {
    countries: geo.countries || [],
    regions: geo.regions || [],
    custom_locations: geo.custom_locations || [],
  };
  return {
    ...adSet,
    targeting: {
      ...(adSet?.targeting || {}),
      ...flat,
      geo_locations: { ...flat },
      /**
       * ⚠️ CLEARING THIS IS NOT OPTIONAL. `geo_unresolved` is the flag that says
       * "nobody has chosen a location", and preLaunchChecks blocks launch on it.
       * The spread above preserves it, so setting a region left the flag behind
       * and the campaign stayed un-launchable with a region visibly set. False
       * rather than deleted: the PATCH deep-merges, so an omitted key keeps the
       * old value.
       */
      geo_unresolved: false,
      // Only meaningful for a local radius; null on every other geo so a plan
      // switched away from local doesn't carry a stale address (null clears it
      // through the PATCH deep-merge, where an omitted key would not).
      local_address: flat.custom_locations.length ? localAddress || null : null,
    },
  };
}

/**
 * Build a plan_data update from a full region intent (all four targeting types).
 * Fans the geo across every ad set. The brief's Region label is derived from the
 * targeting at read time (formatGeoSummary), so no label is stored here. Used by
 * the brief Region editor (chat country-only edits still use buildRegionUpdate).
 *
 * The local radius's structured address is stored on each ad set's targeting as
 * `local_address` so the Region editor can repopulate the address field on
 * reopen. It's a display-only sibling: push.js sends only geo_locations
 * (lat/lng/radius) to Meta, so this never reaches the API.
 */
export function buildGeoUpdate(planData, intent) {
  const geo = intentToPlanGeo(intent);
  const localAddress = intent?.type === "local" ? intent.address || null : null;
  return fanOutAdSets(planData, (a) => applyGeoFull(a, geo, localAddress));
}

/**
 * Derive a RegionPicker initial intent from a plan's current geo, so opening the
 * editor reflects what the plan targets today. The local address isn't stored on
 * the plan (only lat/lng/radius), so callers pass the brand-kit address to
 * prefill the "Near my business" field.
 */
export function planToRegionIntent(planData, storedAddress = null) {
  return geoToRegionIntent(firstGeoTargeting(planData), storedAddress);
}

/** Region intent for ONE ad set's geo (per-ad-set editing). Falls back to US
 * nationwide when the ad set has no geo yet. */
export function adSetToRegionIntent(adSet, storedAddress = null) {
  const t = adSet?.targeting || {};
  const geo = t.geo_locations || {};
  const countries = Array.isArray(geo.countries) ? geo.countries : (Array.isArray(t.countries) ? t.countries : []);
  const regions = Array.isArray(geo.regions) ? geo.regions : (Array.isArray(t.regions) ? t.regions : []);
  const custom = Array.isArray(geo.custom_locations) ? geo.custom_locations : (Array.isArray(t.custom_locations) ? t.custom_locations : []);
  const has = countries.length || regions.length || custom.length;
  return geoToRegionIntent(
    has
      ? { countries, regions, custom_locations: custom, local_address: t.local_address || null }
      : { countries: ["US"], regions: [], custom_locations: [], local_address: null },
    storedAddress,
  );
}

/** Turn a normalized geo shape into a RegionPicker intent. Shared by the plan-
 * level (planToRegionIntent) and per-ad-set (adSetToRegionIntent) readers. */
function geoToRegionIntent(geo, storedAddress = null) {
  if (geo.custom_locations.length) {
    const cl = geo.custom_locations[0];
    return {
      type: "local",
      // Prefer the address stored on the plan (survives even when the brand kit
      // has no address or a different one); fall back to the brand kit for older
      // plans built before local_address was persisted.
      address: geo.local_address || storedAddress || null,
      radius: cl.radius || 25,
      unit: cl.distance_unit === "kilometer" ? "kilometer" : "mile",
    };
  }
  if (geo.regions.length) {
    return {
      type: "states",
      states: geo.regions.map((r) => (typeof r === "string" ? r : r?.code || r?.key)).filter(Boolean),
    };
  }
  const countries = geo.countries.length ? geo.countries : ["US"];
  if (countries.length === 1 && countries[0] === "US") return { type: "nationwide", country: "US" };
  return { type: "countries", countries };
}

function firstGeoTargeting(planData) {
  for (const a of collectAllAdSets(planData)) {
    const t = a?.targeting || {};
    const geo = t.geo_locations || { countries: t.countries, regions: t.regions, custom_locations: t.custom_locations };
    const countries = Array.isArray(geo.countries) ? geo.countries : [];
    const regions = Array.isArray(geo.regions) ? geo.regions : [];
    const custom = Array.isArray(geo.custom_locations) ? geo.custom_locations : [];
    if (countries.length || regions.length || custom.length) {
      return { countries, regions, custom_locations: custom, local_address: t.local_address || null };
    }
  }
  return { countries: ["US"], regions: [], custom_locations: [], local_address: null };
}

// Swap only the CBO/ABO token of a delivery_type, preserving the audience
// suffix (ADVANTAGE_AUDIENCE vs PLAIN). Advantage+ Shopping (ASC) is inherently
// campaign-budget, so it never converts to ABO.
function swapBudgetLevel(deliveryType, level) {
  if (deliveryType === "ADVANTAGE_PLUS_SHOPPING") return deliveryType;
  const plain = typeof deliveryType === "string" && deliveryType.includes("PLAIN");
  const token = level === "adset" ? "ABO" : "CBO";
  return `MANUAL_${token}_${plain ? "PLAIN" : "ADVANTAGE_AUDIENCE"}`;
}

/**
 * Seed every ad set with its own amount, from the campaign total and the split
 * it already carries. An ad set that already has an amount keeps it.
 *
 * ⚠️ AN ABO AD SET WITH NO BUDGET CANNOT LAUNCH. Meta requires daily_budget or
 * lifetime_budget above zero on an ad set the campaign isn't paying for, so the
 * moment the plan flips to ad-set budgets, every set needs a number — including
 * on the chat path, where nobody is looking at the budget panel.
 */
function seedAdSetBudgets(planData) {
  const isLifetime = planData?.budget_period === "lifetime" || planData?.budget_period === "total";
  const total = (isLifetime
    ? (planData?.lifetime_budget_cents ?? planData?.budget_cents)
    : (planData?.daily_budget_cents ?? planData?.budget_cents)) || 0;
  return fanOutAdSets(planData, (a, i, arr) => {
    if (Number(a?.budget_cents) > 0) return a;
    const pct = Number(a?.budget_split_pct) > 0 ? Number(a.budget_split_pct) : 100 / (arr.length || 1);
    return { ...a, budget_cents: Math.round((total * pct) / 100) };
  });
}

/**
 * Set budget control: CBO (campaign budget, Meta allocates) vs ABO (each ad set
 * holds its own). Writes budget_level + a delivery_type whose CBO/ABO token
 * matches, keeping the Advantage+/plain audience suffix intact.
 *
 * Going to ABO seeds the per-ad-set amounts and answers Meta's budget-sharing
 * question with a No — from v24.0 the campaign create call MUST carry
 * is_adset_budget_sharing_enabled when the budgets sit on the ad sets, and the
 * safe answer is the one that keeps each ad set's money its own.
 */
export function buildBudgetLevelUpdate(planData, level) {
  const lvl = level === "adset" ? "adset" : "campaign";
  const base = lvl === "adset" ? seedAdSetBudgets(planData) : {};
  const update = { ...base, budget_level: lvl };
  if (Array.isArray(planData.campaigns)) {
    const carrier = Array.isArray(base.campaigns) ? base.campaigns : planData.campaigns;
    update.campaigns = carrier.map((c) => ({
      ...c,
      budget_level: lvl,
      delivery_type: swapBudgetLevel(c.delivery_type, lvl),
      ...(lvl === "adset" && c.adset_budget_sharing == null ? { adset_budget_sharing: false } : {}),
    }));
  }
  if (lvl === "adset" && planData.adset_budget_sharing == null) update.adset_budget_sharing = false;
  if (planData.delivery_type) update.delivery_type = swapBudgetLevel(planData.delivery_type, lvl);
  return update;
}

/**
 * Meta's ad set budget sharing: each ad set may lend up to 20% of its daily
 * budget to a sibling that is doing better. ABO only — Meta rejects it under a
 * campaign budget — and it needs two ad sets to mean anything.
 *
 * ⚠️ CAMPAIGN-CREATE ONLY, SO THIS IS A DRAFT DECISION. Meta cannot turn sharing
 * ON mid-flight (only off), which is why it is a plan field pushed at launch
 * rather than something we offer to change on a live campaign.
 */
export function buildBudgetSharingUpdate(planData, enabled) {
  const on = Boolean(enabled);
  const update = { adset_budget_sharing: on };
  if (Array.isArray(planData.campaigns)) {
    update.campaigns = planData.campaigns.map((c) => ({ ...c, adset_budget_sharing: on }));
  }
  return update;
}

/**
 * The campaign's booked budget increases (Meta's "high demand periods").
 *
 * ⚠️ PLAN LEVEL BECAUSE THIS IS THE CBO LIST. Under ad set budgets the periods belong to
 * each ad set and buildAdSetBudgetSchedulesUpdate writes them there — "add $50 a day" is a
 * different amount of money depending on how many objects it lands on. See
 * lib/ads/plan/budgetSchedules.
 */
export function buildBudgetSchedulesUpdate(planData, rows) {
  return { budget_schedules: normalizeBudgetSchedules(rows) };
}

/**
 * Set the bid strategy across every ad set. Both cap strategies carry an amount
 * (cents): COST_CAP is the max average cost per result, LOWEST_COST_WITH_BID_CAP
 * (Bid cap) is the max per-auction bid. The automatic strategy clears it. A cap
 * chosen without a valid amount degrades to automatic so push never sends an
 * amount-less cap, which Meta rejects.
 */
const BID_CAP_STRATEGIES = new Set(["COST_CAP", "LOWEST_COST_WITH_BID_CAP"]);

export function buildBidStrategyUpdate(planData, strategy, bidAmountCents = null) {
  const wantsCap = BID_CAP_STRATEGIES.has(strategy);
  const amount = wantsCap && Number(bidAmountCents) > 0 ? Math.round(Number(bidAmountCents)) : null;
  const strat = wantsCap && amount ? strategy : "LOWEST_COST_WITHOUT_CAP";
  // Bid strategy is a CAMPAIGN-level Meta field (CBO), and campaign-level is what
  // push reads — so the edit MUST land there, not on the ad sets (writing ad-set
  // level silently never reached Meta). A user edit is their explicit choice, so
  // clear Blot's rationale.
  const patch = { bid_strategy: strat, bid_amount_cents: amount, bid_rationale: null };
  if (Array.isArray(planData.campaigns)) {
    return { campaigns: planData.campaigns.map((c) => ({ ...c, ...patch })) };
  }
  return patch; // flat-shape plans: push reads planData.bid_strategy
}

/**
 * Pin the campaign's identity (which Facebook Page the ads post as; the linked
 * Instagram follows the Page). A null/empty pageId clears the pin, so push falls
 * back to the account's connected Page. Stored plan-level (Blot uses one identity
 * per campaign push), overriding the account default at launch.
 */
export function buildIdentityUpdate(planData, { pageId, pageName, instagram } = {}) {
  if (!pageId) return { identity: null };
  return {
    identity: {
      page_id: String(pageId),
      page_name: pageName || null,
      // Which account Instagram placements run as: "account" is the one linked
      // to this Page, "page" is Meta's own "use Facebook Page" option, served by
      // a page-backed account so the ad carries the Page's name and picture.
      //
      // ⚠️ WRITTEN EVERY TIME, NEVER LEFT OFF. plan_data is deep-merged, so an
      // omitted key keeps its old value — and a Page change would carry the
      // previous Page's choice across to an account that isn't even linked to
      // the new one.
      instagram: instagram === "page" ? "page" : "account",
    },
  };
}

/**
 * Set the campaign's URL tracking parameters (UTMs). Rows are cleaned — a key is
 * required, keys are trimmed + deduped — and stored under plan_data.tracking.
 * An empty result falls back to Blot's default at read time (getPlanUrlParams),
 * so "clear everything" is the same as "use the default".
 */
/**
 * The OWNER setting Meta's "Optimize text per person" for this plan.
 *
 * ⚠️ TRI-STATE, AND `null` IS NOT `false`. Null hands the call back to Blot,
 * which is not the same as switching the feature off — see
 * lib/ads/creative/textPlacement.js. It also CLEARS Blot's reason, because a
 * stale rationale under a value the owner just changed reads as Blot's word.
 *
 * `decided_by: "user"` is what makes this override the length gate: the owner
 * saw the truncation warning in the editor and chose anyway.
 */
export function buildTextPlacementUpdate(planData, setting) {
  const rest = { ...(planData?.creative_settings || {}) };
  if (setting !== true && setting !== false) {
    delete rest.text_placement;
    return { creative_settings: { ...rest, text_placement: null } };
  }
  return {
    creative_settings: {
      ...rest,
      text_placement: { setting, decided_by: "user", scope: "campaign", reason: null },
    },
  };
}

export function buildTrackingParamsUpdate(planData, rows) {
  const clean = [];
  const seen = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    const key = String(r?.key ?? "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    clean.push({ key, value: String(r?.value ?? "").trim() });
  }
  return { tracking: { ...(planData?.tracking || {}), url_params: clean } };
}

/**
 * Lead destination (Meta conversion location) — WEBSITE vs INSTANT_FORM. Campaign-
 * wide by Meta rule: the type lives on the ad set (optimization_goal +
 * promoted_object + destination_type), so switching it fans across every ad set.
 * Mirrors buildLeadsPlan's config so an edit produces the same shapes the builder
 * would. The specific value (URL / form) stays per-ad on the creative row.
 *   WEBSITE      → OFFSITE_CONVERSIONS, promoted_object {pixel_id, LEAD}, destination WEBSITE
 *   INSTANT_FORM → LEAD_GENERATION,     promoted_object {page_id},         destination ON_AD
 */
export function buildDestinationUpdate(planData, conversionLocation) {
  const loc = conversionLocation === "WEBSITE" ? "WEBSITE" : "INSTANT_FORM";
  const pixelId = planData?.pixel_id || null;
  const optimization_goal = loc === "WEBSITE" ? "OFFSITE_CONVERSIONS" : "LEAD_GENERATION";
  const destination_type = loc === "WEBSITE" ? "WEBSITE" : "ON_AD";
  return {
    lead_conversion_location: loc,
    ...fanOutAdSets(planData, (a) => {
      const prev = a.promoted_object || {};
      // Preserve the ad set's chosen signup event across a location switch —
      // see the matching note in adSetEditTransforms.
      const event = preservedLeadsEvent(a);
      const promoted_object =
        loc === "WEBSITE"
          ? { pixel_id: pixelId, custom_event_type: event, page_id: null, application_id: null, object_store_url: null }
          // page_id preserved when present; else null — push resolves it from the account.
          : { pixel_id: null, custom_event_type: null, page_id: prev.page_id || null, application_id: null, object_store_url: null };
      return { ...a, optimization_goal, optimization_event: event, destination_type, promoted_object };
    }),
  };
}

/**
 * Set the optimization (conversion) event. Writes the plan-level field Meta
 * push + analyzer read, plus every ad-set's copy.
 */
export function buildOptimizationEventUpdate(planData, event) {
  return {
    optimization_event: event,
    // A new event invalidates the review confirmation made about the old one.
    ...CLEARED_ON_EVENT_CHANGE,
    ...fanOutAdSets(planData, (a) => ({
      ...a, optimization_event: event, optimization_custom_event: null,
    })),
  };
}

/**
 * Set the campaign objective. Writes top-level `objective` plus every
 * campaign's copy. Pair with the PATCH `goal` regenerate flag.
 */
export function buildObjectiveUpdate(planData, objective) {
  /**
   * ⚠️ TWO SPELLINGS, TWO HOMES. plan_data.objective is BLOT form ("TRAFFIC") —
   * what resolveOptimization compares against — while each campaign entry uses
   * META form ("OUTCOME_TRAFFIC"), what push sends and the brief renders. The
   * campaign stamp must be written LAST: adSetContainerPartial rebuilds
   * `campaigns` from the original plan, so anything written to it earlier is
   * silently reverted.
   */
  const blot = normalizeToBlotObjective(objective);
  const meta = toMetaObjective(objective);
  const update = { objective: blot };

  const stale = planData?.optimization_event;
  const keepsEvent = !!stale && optimizationEventOptions(blot).includes(stale);

  if (!keepsEvent) {
    // A pick made under the old objective means nothing here. Clear it so the
    // row reads unchecked and the launch gate asks, rather than silently
    // substituting a default the owner never chose.
    update.optimization_event = null;
    update.optimization_custom_event = null;
    update.conversion_event_confirmed_at = null;
    const adSets = getAdSets(planData);
    if (adSets.length) {
      const cleared = adSets.map((a) =>
        optimizationEventOptions(blot).includes(a?.optimization_event)
          ? a
          : { ...a, optimization_event: null },
      );
      Object.assign(update, adSetContainerPartial(planData, cleared));
    }
  }

  // LAST, and on top of whatever container shape the clearing produced.
  const campaigns = update.campaigns || planData.campaigns;
  if (Array.isArray(campaigns)) {
    update.campaigns = campaigns.map((c) => ({ ...c, objective: meta }));
  }

  const renamed = renameForObjective(planData, meta);
  if (renamed) update.campaign_name = renamed;

  return update;
}

/**
 * The campaign's name, re-derived for a new objective — but ONLY while the name
 * is still the one buildCampaignName produced.
 *
 * ⚠️ A HAND-BUILT DRAFT IS SAVED BEFORE ITS OBJECTIVE IS CHOSEN, so it is named
 * "Ellie Pad [by Blot]" while every Blot-built campaign is named
 * "Sales | Ellie Pad [by Blot]" — the same convention with the first half
 * missing, in the header, the nav tree, the drafts list, and the name Meta
 * receives. Answering the objective is what completes it.
 *
 * ⚠️ IT NEVER OVERWRITES A NAME SOMEONE TYPED. The guard is an equality check
 * against the exact string buildCampaignName would have produced for the plan as
 * it stands — no parsing of the stored name, so anything the owner wrote, or any
 * name from a source that does not use this convention, fails the check and is
 * left alone. Returns null when there is nothing to change.
 */
function renameForObjective(planData, metaObjective) {
  const productName = planData?.product_focus?.name || null;
  // No product means the name was built from the business, which plan_data does
  // not record — there is nothing to compare against, so leave it be.
  if (!productName) return null;
  const current = planData?.campaigns?.[0]?.objective || planData?.objective || null;
  const derived = buildCampaignName({ productName, objective: current });
  if (planData?.campaign_name !== derived) return null;
  const next = buildCampaignName({ productName, objective: metaObjective });
  return next === derived ? null : next;
}

/**
 * Declare this campaign's special ad categories.
 *
 * ⚠️ IT WRITES A FLAG AS WELL AS THE LIST. Blot derives categories from the
 * industry, and most industries derive to an empty list — so an empty list alone
 * cannot say whether nobody declared anything or the owner declared "none".
 * `special_ad_categories_declared` is what lets the push send an empty list
 * instead of falling back to the derivation. See push.js.
 */
export function buildSpecialAdCategoriesUpdate(planData, categories) {
  const list = Array.isArray(categories) ? categories.filter(Boolean) : [];
  const campaigns = Array.isArray(planData?.campaigns) && planData.campaigns.length
    ? planData.campaigns
    : [{}];
  return {
    campaigns: campaigns.map((c, i) => (
      i === 0 ? { ...c, special_ad_categories: list, special_ad_categories_declared: true } : c
    )),
  };
}

/**
 * Set the campaign budget: its cadence and its amount.
 *
 * ⚠️ FOUR FIELDS MOVE TOGETHER AND EVERY READER PICKS A DIFFERENT ONE. The push
 * reads budget_period, the ad set split reads daily_budget_cents, the brief
 * reads budget_cents and a lifetime push reads lifetime_budget_cents. Writing
 * one and leaving the others is how a plan comes to claim two budgets, so the
 * whole set is written here, once, for every surface that edits it.
 *
 * A lifetime budget without a duration still stores: Meta needs an end date and
 * the caller is the one that can say so, next to the field the owner is looking
 * at. Per-day then holds the total rather than dividing by a day count nobody set.
 */
export function buildBudgetUpdate(planData, { period, cents, durationDays = null }) {
  const days = durationDays ?? planData?.schedule?.duration_days ?? null;
  if (period === "lifetime" || period === "total") {
    return {
      budget_period: "lifetime",
      lifetime_budget_cents: cents,
      budget_cents: cents,
      daily_budget_cents: days ? Math.round(cents / days) : cents,
    };
  }
  return {
    budget_period: "daily",
    daily_budget_cents: cents,
    lifetime_budget_cents: null,
    ...(days ? { budget_cents: cents * days } : {}),
  };
}

/**
 * Convert an amount when the cadence flips, so the spend PACE carries over
 * instead of the number. $100/day over 14 days becomes $1,400 total, not $100
 * total — which would be a 93% budget cut nobody asked for.
 */
export function convertBudgetCadence(cents, { from, to, durationDays }) {
  if (!Number.isFinite(cents) || cents <= 0 || !durationDays || from === to) return cents;
  const toLifetime = to === "lifetime" || to === "total";
  return toLifetime ? cents * durationDays : Math.round(cents / durationDays);
}

/**
 * Set product AOV (basket value, cents). Mirrors ProductEditor — writes every
 * persistence path the regenerate cascade + view model read so all surfaces
 * re-derive consistently.
 */
export function buildAovUpdate(aovCents) {
  return {
    aov_cents: aovCents,
    economics: { aov_cents: aovCents },
    source_inputs_snapshot: { aov_cents: aovCents },
  };
}

/**
 * Set gross margin %. Mirrors ProductEditor — writes every persistence path the
 * break-even / target-CPA cascade reads so all surfaces re-derive consistently.
 */
export function buildMarginUpdate(marginPct) {
  return {
    margin_percent: marginPct,
    economics: { margin_percent: marginPct },
    source_inputs_snapshot: { margin_percent: marginPct },
  };
}

/**
 * Resize the creative test. Either `angles` or `ads` (or both) may be set;
 * the other holds at its current value, and ads_per_angle is recomputed —
 * matching TestingEditor. test_structure deep-merges, preserving siblings.
 */
export function buildTestStructureUpdate(planData, { angles, ads } = {}) {
  const pd = planData || {};
  const current = getAdAndAngleCounts(pd);
  const nextAngles = angles != null ? angles : pd.test_structure?.angles_planned ?? current.angleCount;
  const nextAds = ads != null ? ads : pd.test_structure?.ad_count ?? current.adCount;
  const a = Math.max(1, Number(nextAngles) || 1);
  const d = Math.max(1, Number(nextAds) || 1);
  return { test_structure: { angles_planned: a, ad_count: d, ads_per_angle: Math.ceil(d / a) } };
}

/**
 * The country code the plan currently targets. Falls back to "US" so the
 * brief never renders blank (matches normalizeGeo's default).
 */
export function pickCurrentCountry(planData) {
  for (const adSet of collectAllAdSets(planData)) {
    const country = adSet?.targeting?.geo_locations?.countries?.[0]
      || adSet?.targeting?.countries?.[0];
    if (country) return country;
  }
  return "US";
}

function collectAllAdSets(planData) {
  if (!planData) return [];
  const out = [];
  if (Array.isArray(planData.ad_sets)) out.push(...planData.ad_sets);
  if (Array.isArray(planData.audience?.ad_sets)) out.push(...planData.audience.ad_sets);
  if (Array.isArray(planData.campaigns)) {
    for (const c of planData.campaigns) {
      if (Array.isArray(c.ad_sets)) out.push(...c.ad_sets);
    }
  }
  return out;
}

/**
 * Recursively merge `updates` into `base`, preserving sibling fields inside
 * nested objects. Arrays and primitives in `updates` overwrite. Mirrors the
 * server-side deepMergePlanData in /api/plans/[id] so the compose loop in
 * applyPlanEdit lands fan-out edits the same way the PATCH route will.
 */
export function deepMergePlanData(base, updates) {
  if (base == null || typeof base !== "object" || Array.isArray(base)) return updates;
  if (updates == null || typeof updates !== "object" || Array.isArray(updates)) return updates;
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (
      value && typeof value === "object" && !Array.isArray(value) &&
      result[key] && typeof result[key] === "object" && !Array.isArray(result[key])
    ) {
      result[key] = deepMergePlanData(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}
