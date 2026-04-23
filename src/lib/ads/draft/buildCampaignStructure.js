/**
 * Deterministic campaign structure — Phase 2 + Phase 4.
 * Builds ad_sets from budget, objective, businessProfile, and audienceConfig.
 * Meta-aligned: consolidate ad sets for faster learning.
 *
 * Default: 1 broad (cold) ad set. A lookalike split only happens when:
 *   1. Customer list has 500+ matched users on Meta
 *   2. Budget is high enough that BOTH ad sets can exit learning phase
 * Retargeting splits are deferred to Phase 5 (needs verified pixel pool size).
 *
 * Every ad_set includes audience_type ("cold" or "lookalike") and geo targeting.
 *
 * @see Meta: "Combine ad sets... When you run too many ad sets at the same time, each one gets fewer opportunities to learn."
 * @see Meta: ~50 optimization events in 7 days to exit learning phase
 * @see Meta: Min budget = Target CPA × 50 ÷ 7 (third-party interpretation)
 */

import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import {
  calculateBreakEvenCPA,
  calculateMinBudgetForLearning,
} from "@/lib/ads/business/mathHelpers";

const BROAD_AD_SET_NAME = "Broad audience — Let Meta find your best customers";
const LOOKALIKE_AD_SET_NAME = "Lookalike — People similar to your customers";
const RETARGETING_AD_SET_NAME = "Retargeting — People who visited your site";

/**
 * Build deterministic campaign structure.
 * @param {Object} params
 * @param {number} params.budgetCents - Daily budget in cents
 * @param {string} params.objective - Meta objective (OUTCOME_LEADS, OUTCOME_SALES, etc.)
 * @param {Object} [params.businessProfile] - From buildBusinessProfile
 * @param {Object} [params.audienceConfig] - From buildAudienceConfig (Phase 4)
 * @returns {{ ad_sets: Array, campaignType: string, reasoning: string }}
 */
export function buildCampaignStructure({ budgetCents, objective, businessProfile = {}, audienceConfig = null }) {
  const tier = getBudgetTier(budgetCents);
  const tierDef = BUDGET_TIERS[tier] || BUDGET_TIERS.tier_0;
  const isColdStart = businessProfile.isColdStart === true;
  const aovCents = businessProfile.AOV != null ? Number(businessProfile.AOV) : null;
  const margin = businessProfile.grossMarginPercent != null ? Number(businessProfile.grossMarginPercent) : null;
  const campaignType = tierDef.campaignType;
  const optimizationEvent = objective === "OUTCOME_SALES" ? "OUTCOME_SALES" : objective || "OUTCOME_LEADS";
  const targetCPA = getTargetCPA(aovCents, margin);

  const geo = audienceConfig?.geo || { country: "US", states: [] };
  const geoTargeting = buildGeoTargeting(geo);

  // Cold start: always 1 broad ad set, no splits
  if (isColdStart) {
    const adSets = [buildColdAdSet(budgetCents, optimizationEvent, geoTargeting, audienceConfig)];
    return { ad_sets: adSets, campaignType, reasoning: "New to ads -- one broad audience lets Meta build signal first. Scale after you have results." };
  }

  // Determine which audience splits are viable (signal exists)
  const hasLookalike = audienceConfig?.lookalike?.viable === true;
  const hasRetargeting = audienceConfig?.retargeting?.eligible === true;

  // No audience signals: 1 broad ad set
  if (!hasLookalike && !hasRetargeting) {
    const adSets = [buildColdAdSet(budgetCents, optimizationEvent, geoTargeting, audienceConfig)];
    return {
      ad_sets: adSets,
      campaignType,
      reasoning: `At $${(budgetCents / 100).toFixed(0)}/day, one broad audience lets Meta find your best customers. Simple setup, faster learning.`,
    };
  }

  // Calculate budget splits. Retargeting gets its % first, then lookalike, then cold gets the rest.
  // Lookalike allocation varies by confidence tier: marginal (15%), useful (25%), strong (30%)
  const retPct = hasRetargeting ? audienceConfig.retargeting.budgetPct : 0;
  const lookTier = audienceConfig?.lookalike?.tier;
  const lookPct = hasLookalike
    ? (lookTier === "marginal" ? 15 : lookTier === "strong" ? 30 : 25)
    : 0;
  const coldPct = 100 - retPct - lookPct;

  const coldCents = Math.round(budgetCents * coldPct / 100);
  const lookCents = hasLookalike ? Math.round(budgetCents * lookPct / 100) : 0;
  const retCents = hasRetargeting ? (budgetCents - coldCents - lookCents) : 0;

  // Budget gate: every ad set needs enough for Meta to exit learning
  if (targetCPA > 0) {
    const minPerSet = calculateMinBudgetForLearning(targetCPA, 50);
    const allCents = [coldCents, lookCents, retCents].filter((c) => c > 0);
    if (allCents.some((c) => c < minPerSet)) {
      const adSets = [buildColdAdSet(budgetCents, optimizationEvent, geoTargeting, audienceConfig)];
      return {
        ad_sets: adSets,
        campaignType,
        reasoning: `At $${(budgetCents / 100).toFixed(0)}/day, one broad audience ensures enough budget for Meta to exit learning (~50 events/week). Audience splits available at higher budgets.`,
      };
    }
  }

  // Build ad sets
  const adSets = [buildColdAdSet(coldCents, optimizationEvent, geoTargeting, audienceConfig)];
  adSets[0].budget_split_pct = coldPct;

  if (hasLookalike) {
    adSets.push({
      name: LOOKALIKE_AD_SET_NAME,
      audience_type: "lookalike",
      budget_cents: lookCents,
      budget_split_pct: lookPct,
      targeting: { ...geoTargeting, source_audience_id: audienceConfig.customerListAudienceId },
      optimization_event: optimizationEvent,
      exclude_existing_customers: audienceConfig?.excludeExistingCustomers || false,
    });
  }

  if (hasRetargeting) {
    adSets.push({
      name: RETARGETING_AD_SET_NAME,
      audience_type: "retargeting",
      budget_cents: retCents,
      budget_split_pct: retPct,
      targeting: { ...geoTargeting, retargeting_audience_id: audienceConfig.retargeting.audienceId, retargeting_window_days: 30 },
      optimization_event: optimizationEvent,
      exclude_existing_customers: false,
    });
  }

  // Phase 4C: if prior learnings flagged a preferred audience type, tilt the
  // split toward it (+10pp, capped at 60%), rebalancing the others
  // proportionally. Modest tilt — we stay diversified, but weight toward what
  // worked. Only applies when the preferred type is actually present here.
  const preferred = audienceConfig?.preferredAudienceType;
  if (preferred && adSets.length > 1 && adSets.some((a) => a.audience_type === preferred)) {
    tiltAdSetBudgets(adSets, preferred, budgetCents);
  }

  const parts = ["broad audience"];
  if (hasLookalike) parts.push("lookalike");
  if (hasRetargeting) parts.push("retargeting");
  const budget = `$${(budgetCents / 100).toFixed(0)}/day`;
  const tiltNote = preferred && adSets.some((a) => a.audience_type === preferred && adSets.length > 1)
    ? ` ${audienceTypeLabel(preferred)} budget weighted up — this audience type won for this product previously.`
    : "";

  return {
    ad_sets: adSets,
    campaignType,
    reasoning: `At ${budget}, ${adSets.length} ad sets: ${parts.join(", ")}. Each audience type serves a different stage of the funnel.${tiltNote}`,
  };
}

function audienceTypeLabel(type) {
  return type === "cold" ? "Broad"
    : type === "lookalike" ? "Lookalike"
    : type === "retargeting" ? "Retargeting"
    : type;
}

/**
 * Tilt the adSets budget splits toward `preferred` by +10pp (capped at 60),
 * rebalancing the others proportionally. Mutates adSets in place.
 */
function tiltAdSetBudgets(adSets, preferred, totalBudgetCents) {
  const TILT_POINTS = 10;
  const MAX_PCT = 60;

  const targetIdx = adSets.findIndex((a) => a.audience_type === preferred);
  if (targetIdx < 0) return;

  const current = adSets[targetIdx].budget_split_pct || 0;
  const newPct = Math.min(current + TILT_POINTS, MAX_PCT);
  const delta = newPct - current;
  if (delta <= 0) return;

  // Pull `delta` proportionally from the others
  const others = adSets.filter((_, i) => i !== targetIdx);
  const othersTotal = others.reduce((sum, a) => sum + (a.budget_split_pct || 0), 0);
  if (othersTotal <= 0) return;

  adSets[targetIdx].budget_split_pct = newPct;
  for (const a of others) {
    const share = (a.budget_split_pct || 0) / othersTotal;
    a.budget_split_pct = Math.max(0, Math.round((a.budget_split_pct || 0) - delta * share));
  }

  // Re-normalize cents so they sum to totalBudgetCents and match new pcts
  for (const a of adSets) {
    a.budget_cents = Math.round(totalBudgetCents * (a.budget_split_pct || 0) / 100);
  }
}

function getTargetCPA(aovCents, marginPercent) {
  if (aovCents == null || aovCents <= 0 || marginPercent == null || marginPercent <= 0) return 0;
  return calculateBreakEvenCPA(aovCents, marginPercent);
}

function buildColdAdSet(budgetCents, optimizationEvent, geoTargeting, audienceConfig) {
  return {
    name: BROAD_AD_SET_NAME,
    audience_type: "cold",
    budget_cents: budgetCents,
    budget_split_pct: 100, // will be recalculated if other ad sets exist
    targeting: { ...geoTargeting },
    optimization_event: optimizationEvent,
    exclude_existing_customers: audienceConfig?.excludeExistingCustomers || false,
  };
}

/**
 * Build geo targeting for Meta adsets.
 *
 * Accepts both the new type-tagged shape from the rebuilt IntakeGeoCard
 *   { type: "local" | "nationwide" | "states" | "countries", ... }
 * and the legacy shape { country, states } for any in-flight plans.
 *
 * Output shape mirrors Meta's targeting.geo_locations fields so push.js can
 * spread it directly into the Meta API payload.
 */
function buildGeoTargeting(geo) {
  if (!geo) return { countries: ["US"] };

  // Local: radius-based targeting via Meta custom_locations.
  if (geo.type === "local" && geo.address?.lat != null && geo.address?.lng != null) {
    return {
      custom_locations: [{
        latitude: Number(geo.address.lat),
        longitude: Number(geo.address.lng),
        radius: Number(geo.radius) || 25,
        distance_unit: geo.unit || "mile",
        name: geo.address.line1 || geo.address.city || "Business location",
      }],
    };
  }

  // Multiple countries.
  if (geo.type === "countries" && geo.countries?.length) {
    return { countries: geo.countries };
  }

  // Specific states (new + legacy shapes both fall here when states[] has items).
  const country = geo.country || "US";
  if (geo.states?.length) {
    return { countries: [country], regions: geo.states.map((s) => ({ key: `${country}:${s}` })) };
  }

  // Nationwide (default).
  return { countries: [country] };
}
