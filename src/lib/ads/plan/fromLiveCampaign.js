/**
 * A LIVE Meta campaign, in the shape the plan's settings form already reads.
 *
 * ⚠️ THIS EXISTS SO THE SETUP TAB IS THE SAME PAGE AS THE DRAFT, NOT A LOOKALIKE. The draft's
 * settings sections (CampaignDetailsSection, CampaignBudgetSection, ConversionSection,
 * BudgetScheduleSection, AudienceSection, DeliverySection) and every editor behind them read
 * plan_data's snake_case shape. Setup reads Meta's camelCase one. Two sets of components
 * saying the same eight things is how the two pages drift, so the DATA is converted once,
 * here, and the components stay single.
 *
 * ⚠️ IT IS A READ SHAPE, NEVER A PLAN. Nothing here is persisted. The Setup tab writes
 * straight to Meta through /api/campaign-actions/execute and re-reads; plan_data stays the
 * draft's business, mirrored only where the executor already mirrors it (planBudgetSync).
 *
 * Pure — no IO.
 */

import { ATTRIBUTION_PRESETS, ATTRIBUTION_DEFAULT } from "./attributionPresets";
import { PLACEMENT_PLATFORMS } from "./adSetEditTransforms";

/** The locales an ad set is most often restricted to, so the field reads as words. */
const LOCALE_NAMES = {
  6: "English (US)", 24: "English (UK)", 23: "English (All)", 5: "Spanish", 7: "Spanish (Spain)",
  9: "French", 10: "German", 12: "Italian", 16: "Portuguese (Brazil)", 17: "Portuguese (Portugal)",
  28: "Dutch", 46: "Japanese", 48: "Korean", 52: "Chinese (Simplified)", 1: "Catalan",
};

const cents = (v) => (v == null || v === "" ? null : Math.round(Number(v)) || null);

/** Meta's attribution_spec back to the preset key the drawer offers, else the default. */
export function attributionKeyFromSpec(spec) {
  if (!Array.isArray(spec) || !spec.length) return ATTRIBUTION_DEFAULT;
  const norm = (list) =>
    [...list]
      .map((s) => `${String(s.event_type || s.eventType || "").toUpperCase()}:${s.window_days ?? s.windowDays}`)
      .sort()
      .join("|");
  const mine = norm(spec);
  for (const [key, preset] of Object.entries(ATTRIBUTION_PRESETS)) {
    if (norm(preset.spec) === mine) return key;
  }
  // A window Meta has that the drawer does not offer. The default key would claim the ad set
  // runs Meta's default when it does not, so an unmatched spec keeps its own key and the
  // field renders it read-only anyway (attribution is locked on a live ad set).
  return ATTRIBUTION_DEFAULT;
}

/** Meta's adset_schedule (minute windows per day) back to the plan's single day+hour window. */
export function daypartingFromSchedule(schedule) {
  if (!Array.isArray(schedule) || !schedule.length) return null;
  const days = [...new Set(schedule.flatMap((s) => (Array.isArray(s.days) ? s.days : [])))].sort((a, b) => a - b);
  if (!days.length) return null;
  const start = Math.min(...schedule.map((s) => Number(s.start_minute) || 0));
  const end = Math.max(...schedule.map((s) => Number(s.end_minute) || 0));
  if (!(end > start)) return null;
  return { days, start_hour: Math.floor(start / 60), end_hour: Math.ceil(end / 60) };
}

/**
 * Meta's raw targeting spec back to the plan's flat targeting.
 *
 * ⚠️ READ `targeting.raw`, NOT THE TRANSFORMED SUMMARY. The summary flattens locations into
 * one list of {type, ...} rows, which cannot be turned back into "3 states" vs "10mi around
 * Austin" — and that distinction is the whole of regionSummary. The raw spec is kept on the
 * transform for exactly this.
 */
export function targetingFromLive(raw) {
  const t = raw || {};
  const geo = t.geo_locations || {};
  const flexible = Array.isArray(t.flexible_spec) ? t.flexible_spec : [];
  const interests = [
    ...(Array.isArray(t.interests) ? t.interests : []),
    ...flexible.flatMap((f) => (Array.isArray(f?.interests) ? f.interests : [])),
  ];
  const seen = new Set();
  const out = {
    // 1 or absent is Meta's own default for a modern ad set. Only an explicit 0 is "off".
    advantage_audience: Number(t.targeting_automation?.advantage_audience) !== 0,
    age_min: typeof t.age_min === "number" ? t.age_min : 18,
    age_max: typeof t.age_max === "number" ? t.age_max : 65,
    genders: Array.isArray(t.genders) ? t.genders : [],
    countries: Array.isArray(geo.countries) ? geo.countries : [],
    regions: Array.isArray(geo.regions) ? geo.regions : [],
    cities: Array.isArray(geo.cities) ? geo.cities : [],
    custom_locations: Array.isArray(geo.custom_locations) ? geo.custom_locations : [],
    zips: Array.isArray(geo.zips) ? geo.zips : [],
    geo_locations: geo,
    // A live ad set HAS a location by definition, so nothing here is ever unresolved. The
    // flag is a draft concept and leaving it true would put a "Needs your input" ring on a
    // campaign that is already spending.
    geo_unresolved: false,
    local_address: null,
    interests: interests.filter((i) => {
      const id = String(i?.id ?? "");
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    }).map((i) => ({ id: String(i.id), name: i.name || String(i.id) })),
    locales: (Array.isArray(t.locales) ? t.locales : []).map((l) => {
      const key = Number(typeof l === "object" ? l?.key : l);
      return { key, name: LOCALE_NAMES[key] || `Language ${key}` };
    }).filter((l) => Number.isFinite(l.key)),
    custom_audiences: (Array.isArray(t.custom_audiences) ? t.custom_audiences : []).map((a) => ({ id: String(a?.id ?? a) })),
    excluded_custom_audiences: (Array.isArray(t.excluded_custom_audiences) ? t.excluded_custom_audiences : [])
      .map((a) => ({ id: String(a?.id ?? a) })),
    publisher_platforms: Array.isArray(t.publisher_platforms) ? t.publisher_platforms : [],
  };
  // A radius buy stores its address on the plan so the picker reopens where it was. Meta
  // only keeps the coordinates, so the address string it does keep stands in.
  const first = out.custom_locations[0];
  if (first) {
    out.local_address = {
      lat: first.latitude ?? first.lat ?? null,
      lng: first.longitude ?? first.lng ?? null,
      formatted: first.address_string || first.name || null,
      city: first.city || null,
    };
  }
  for (const p of PLACEMENT_PLATFORMS) {
    const key = `${p}_positions`;
    if (Array.isArray(t[key]) && t[key].length) out[key] = t[key];
  }
  return out;
}

/** One live ad set in the plan's shape. */
export function adSetFromLive(adSet) {
  if (!adSet) return null;
  const promoted = adSet.promotedObject || {};
  return {
    // The Meta id, so a save knows which object to write to. The draft's ad sets carry
    // `ad_set_id_local` instead, and nothing reads both.
    meta_adset_id: adSet.id,
    name: adSet.name,
    name_override: adSet.name,
    conversion_location: adSet.destinationType === "ON_AD" ? "INSTANT_FORM" : "WEBSITE",
    destination_type: adSet.destinationType || null,
    optimization_goal: adSet.optimizationGoal || null,
    optimization_event: promoted.custom_event_type || null,
    promoted_object: promoted,
    pixel_id: promoted.pixel_id || null,
    budget_cents: cents(adSet.dailyBudget) ?? cents(adSet.lifetimeBudget),
    daily_min_spend_target_cents: cents(adSet.dailyMinSpendTarget),
    daily_spend_cap_cents: cents(adSet.dailySpendCap),
    bid_strategy: adSet.bidStrategy || null,
    bid_amount_cents: cents(adSet.bidAmount),
    billing_event: adSet.billingEvent || null,
    start_time: adSet.startTime || null,
    end_time: adSet.endTime || null,
    /**
     * ⚠️ THE FLIGHT IS THE AD SET'S, AND THE FORM NOW READS IT HERE. Meta keeps start and end
     * on the ad set and derives the campaign's from them, so this is the real answer to
     * "when does this run" — and two ad sets in one campaign can legitimately differ.
     */
    schedule: scheduleFromAdSet(adSet),
    dayparting: daypartingFromSchedule(adSet.schedule),
    attribution_window: attributionKeyFromSpec(adSet.attributionSpec),
    // Meta's VALUE goal maximises what the conversions are worth rather than how many there
    // are. Anything else is the ordinary conversion goal, which is what the picker calls
    // "Maximize number of conversions".
    performance_goal: adSet.optimizationGoal === "VALUE" ? "VALUE" : "CONVERSIONS",
    incremental_attribution: Boolean(adSet.isIncrementalAttribution),
    targeting: targetingFromLive(adSet.targeting?.raw),
  };
}

/**
 * A live campaign and its ad sets as one plan-shaped object.
 *
 * ⚠️ THE BUDGET LEVEL IS READ FROM WHERE THE MONEY ACTUALLY IS, never assumed. A campaign
 * carrying an amount is Advantage campaign budget and Meta splits it; otherwise each ad set
 * holds its own. Getting this backwards is how an edit lands on the level that does not hold
 * the money, which Meta accepts and silently ignores.
 */
export function planShapeFromLive(campaign, adSets = []) {
  const campaignHoldsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const isLifetime = campaignHoldsBudget
    ? !!campaign?.lifetimeBudget
    : adSets.some((a) => a?.lifetimeBudget);
  const sets = adSets.map(adSetFromLive).filter(Boolean);
  const amount = campaignHoldsBudget
    ? cents(campaign.dailyBudget) ?? cents(campaign.lifetimeBudget)
    : sets.reduce((sum, a) => sum + (a.budget_cents || 0), 0) || null;

  return {
    campaign_name: campaign?.name || "",
    // Meta's raw enum. normalizeToBlotObjective reads either, and objectiveOptions keys on
    // this one, so the objective row shows the campaign's real objective rather than "Not set".
    objective: campaign?.objectiveRaw || campaign?.objective || null,
    budget_level: campaignHoldsBudget ? "campaign" : "adset",
    budget_period: isLifetime ? "lifetime" : "daily",
    budget_cents: amount,
    daily_budget_cents: isLifetime ? null : amount,
    lifetime_budget_cents: isLifetime ? amount : null,
    spend_cap_cents: cents(campaign?.spendCap),
    // Meta keeps the flight on the ad sets. The first one that has dates is the campaign's
    // run as far as the form is concerned, which is what Blot launches anyway: one flight.
    schedule: scheduleFromLive(campaign, adSets),
    pixel_id: sets.find((a) => a.pixel_id)?.pixel_id || null,
    ad_account_id: campaign?.accountId || null,
    campaigns: [{
      meta_campaign_id: campaign?.id || null,
      objective: campaign?.objectiveRaw || campaign?.objective || null,
      special_ad_categories: campaign?.specialAdCategories || [],
      budget_level: campaignHoldsBudget ? "campaign" : "adset",
      bid_strategy: campaign?.bidStrategy || null,
      bid_amount_cents: null,
      spend_cap_cents: cents(campaign?.spendCap),
      adset_budget_sharing: false,
      ad_sets: sets,
    }],
  };
}

/** One ad set's own flight, in the shape the schedule drawer reads. */
export function scheduleFromAdSet(adSet) {
  const day = (iso) => (iso ? String(iso).slice(0, 10) : null);
  const start = day(adSet?.startTime);
  const end = day(adSet?.endTime);
  if (!start && !end) return null;
  const days = start && end
    ? Math.max(1, Math.round((new Date(end) - new Date(start)) / 86_400_000))
    : null;
  return { start_date: start, end_date: end, duration_days: days };
}

/** Start and end dates as the schedule drawer reads them. */
export function scheduleFromLive(campaign, adSets = []) {
  const day = (iso) => (iso ? String(iso).slice(0, 10) : null);
  const start = day(campaign?.startTime) || day(adSets.find((a) => a?.startTime)?.startTime);
  const end = day(campaign?.endTime) || day(adSets.find((a) => a?.endTime)?.endTime);
  if (!start && !end) return null;
  const days = start && end
    ? Math.max(1, Math.round((new Date(end) - new Date(start)) / 86_400_000))
    : null;
  return { start_date: start, end_date: end, duration_days: days };
}
