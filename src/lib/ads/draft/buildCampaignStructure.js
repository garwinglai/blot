/**
 * buildCampaignStructure — Phase 4 thin adapter.
 *
 * Before Phase 4, this module implemented tier-based audience splits (cold /
 * lookalike / retargeting) with ABO/CBO budget branching. That logic has
 * been replaced by the Phase 4 plan builders in src/lib/ads/plan/.
 *
 * This file now exists only as a BACKWARD COMPATIBILITY ADAPTER. It:
 *   1. Accepts the legacy call signature (budgetCents + objective + audienceConfig).
 *   2. Delegates the real structural work to Phase 4's routeObjective().
 *   3. Maps Phase 4's canonical plan_data shape back into the legacy shape
 *      the remaining callers expect ({ ad_sets, campaignType, reasoning }).
 *
 * Phase 7 rewires prefillPlanFields to call Phase 4 builders directly; once
 * that lands and the legacy callers (plans/[id]/route.js regenerate path,
 * detectCascadedChanges) are updated to read plan_data.ad_sets directly,
 * this file can be deleted entirely.
 */

import { routeObjective } from "@/lib/ads/plan/routeObjective";

const LEGACY_CAMPAIGN_TYPE = "ADVANTAGE_PLUS";

/**
 * @param {Object} params
 * @param {number} params.budgetCents — Daily budget in cents.
 * @param {string} params.objective — Meta objective (OUTCOME_SALES, OUTCOME_LEADS, ...).
 * @param {Object} [params.businessProfile]
 * @param {Object} [params.audienceConfig] — Legacy audience config (buildAudienceConfig shape).
 *   Phase 4 builders don't use this shape — we extract the pieces we need.
 * @returns {{ ad_sets: Array, campaignType: string, reasoning: string }}
 */
export function buildCampaignStructure({
  budgetCents,
  objective,
  businessProfile = {},
  audienceConfig = null,
}) {
  const normalizedObjective = normalizeObjective(objective);

  // Map the legacy audienceConfig → new customer_list_audiences shape.
  // Legacy config has customerListAudienceId (Past Customers CA) and
  // potentially retargeting. It doesn't have separate value_based / lookalike
  // IDs — those are Phase 3 additions the old callers never populated.
  const customer_list_audiences = audienceConfig?.customerListAudienceId
    ? {
        past_customers_audience_id: audienceConfig.customerListAudienceId,
        value_based_audience_id: null,
        lookalike_audience_id: null,
        lookalike_source: null,
        lookalike_countries: [],
        list_name: "Customers",
      }
    : null;

  // Build minimal input for Phase 4 builders. Missing pieces (brand_name,
  // product_focus, schedule) get sensible defaults for this legacy path —
  // callers on this path don't need a fully-populated plan, just the
  // structural ad_sets output.
  const phase4Input = {
    brand_name: businessProfile.brand_name || "Campaign",
    product_focus: {
      product_id: businessProfile.product_id || "unknown",
      name: businessProfile.product_name || "Product",
      price_cents: businessProfile.AOV || 5000,
      margin_percent: businessProfile.grossMarginPercent ?? 50,
    },
    geo: legacyGeoToNew(audienceConfig?.geo),
    budget: { period: "daily", daily_budget_cents: budgetCents },
    schedule: {
      start_date: new Date().toISOString().slice(0, 10),
      end_date: null,
      duration_days: 14,
    },
    customer_list_audiences,
    cohort: null, // Legacy path has no cohort metrics — retention won't trigger.

    // Objective-specific extras. We pass enough for each builder to not throw,
    // even if the values aren't perfect for the legacy path.
    pixel_id: businessProfile.pixel_id || null,
    page_id: businessProfile.page_id || null,
    app: businessProfile.app || null,
    target_cpi_cents: businessProfile.target_cpi_cents || 500,
    optimization_stage: "INSTALL",
    conversion_location: "WEBSITE",
  };

  let fragment;
  try {
    fragment = routeObjective(normalizedObjective, phase4Input);
  } catch (err) {
    // Unsupported objective (Traffic / Awareness / Engagement) or input validation
    // failure. Return a minimal single-ad-set fallback so legacy callers don't crash.
    return legacyFallback(budgetCents, err?.message);
  }

  return {
    ad_sets: fragment.ad_sets.map(adaptAdSetToLegacyShape),
    campaignType: LEGACY_CAMPAIGN_TYPE,
    reasoning: extractReasoning(fragment),
  };
}

function normalizeObjective(objective) {
  if (!objective) return "OUTCOME_SALES";
  if (objective.startsWith("OUTCOME_")) return objective;
  return `OUTCOME_${objective}`;
}

/**
 * Legacy geo shape: { country: "US", states: [] } or { type, country, countries, regions, custom_locations }
 * New shape: { type, countries, regions, custom_locations } matching intake.
 */
function legacyGeoToNew(legacyGeo) {
  if (!legacyGeo) return { type: "nationwide", countries: ["US"] };
  if (legacyGeo.type) return legacyGeo; // already new-shape
  return {
    type: "nationwide",
    countries: [legacyGeo.country || "US"],
    regions: legacyGeo.states || [],
  };
}

/**
 * Map a Phase 4 ad set → the legacy output shape the current plan_data
 * consumers expect.
 *
 * Legacy consumers look at: name, audience_type, budget_cents,
 * budget_split_pct, targeting, optimization_event, exclude_existing_customers.
 */
function adaptAdSetToLegacyShape(newAdSet) {
  return {
    name: newAdSet.name,
    audience_type: newAdSet.role === "retention" ? "retention" : "cold",
    role: newAdSet.role,
    budget_cents: null, // CBO — budget is at campaign level
    budget_split_pct: newAdSet.budget_split_pct,
    targeting: newAdSet.targeting,
    optimization_event: newAdSet.optimization_event,
    optimization_goal: newAdSet.optimization_goal,
    ads_per_ad_set: newAdSet.ads_per_ad_set,
    exclude_existing_customers:
      (newAdSet.targeting?.excluded_custom_audiences || []).length > 0,
  };
}

function extractReasoning(fragment) {
  const adSetAudit = fragment.audit?.entries?.find((e) => e.key === "ad_set_count");
  return adSetAudit?.explanation ||
    "Advantage+ configuration: single prospecting ad set with Advantage+ Audience.";
}

function legacyFallback(budgetCents, errorMessage) {
  return {
    ad_sets: [{
      name: "Prospecting — broad audience",
      audience_type: "cold",
      role: "prospecting",
      budget_cents: budgetCents,
      budget_split_pct: 100,
      targeting: {
        geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
        custom_audiences: [],
        excluded_custom_audiences: [],
        targeting_automation: { advantage_audience: 1 },
        age_range: { min: 18, max: 65 },
      },
      optimization_event: "PURCHASE",
      optimization_goal: "OFFSITE_CONVERSIONS",
      ads_per_ad_set: 3,
      exclude_existing_customers: false,
    }],
    campaignType: LEGACY_CAMPAIGN_TYPE,
    reasoning: errorMessage
      ? `Legacy fallback: ${errorMessage}`
      : "Legacy fallback: single prospecting ad set.",
  };
}
