import { getAdSetsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

/**
 * plan_data schema — the contract between Blot's planning layer (Phase 4)
 * and its downstream consumers (Phase 5 plan brief UI, Phase 8 Meta push).
 *
 * This file is the SOURCE OF TRUTH for the shape of `campaign_plans.plan_data`.
 * Any change here is a breaking change for the UI and the push flow.
 *
 * Design principles:
 *   1. Snake_case throughout (matches DB column convention).
 *   2. Every field has a clear owner (Phase 4 produces; consumer reads).
 *   3. Nothing hidden — derived values Blot used to reach a decision are
 *      captured alongside the decision so the UI can explain reasoning.
 *   4. Money in integer cents; percentages as 0–100 integers; rates as 0–1
 *      decimals (matches Phase 2 math conventions).
 *   5. Required vs optional is explicit per field.
 *
 * Plan version: 4.0 — the Advantage+ Conversion model (Sales/Leads/App).
 * Pre-4.0 plans used the legacy ABO/CBO/DCO shape; Phase 4 replaces them
 * outright. The `plan_version` field lets readers detect which shape applies.
 *
 * NOT IN SCOPE FOR PHASE 4 V1:
 *   - OUTCOME_TRAFFIC / OUTCOME_AWARENESS / OUTCOME_ENGAGEMENT — see
 *     PHASE-4-DEFERRED-SCOPE.md. Those will need additional fields on this
 *     schema (e.g. `frequency_control_specs` for Awareness, `destination_type`
 *     for Messaging) when they ship. Keep the schema additive.
 */


// ──────────────────────────────────────────────────────────────────────────
// Top-level plan_data
// ──────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} PlanData
 * @property {"4.0"} plan_version — Schema version. Pre-4.0 plans use the legacy ABO/CBO shape.
 * @property {string} built_at — ISO timestamp of when Phase 4 built this plan.
 *
 * @property {Objective} objective — User's chosen campaign goal.
 * @property {ConstraintRegime} constraint_regime — Standard or Special Ad Category.
 * @property {string[]} special_ad_categories — ISO Meta SAC codes (e.g. ["HOUSING"]).
 *   Empty array when constraint_regime is "STANDARD".
 *
 * @property {Campaign} campaign — Single campaign spec.
 * @property {AdSet[]} ad_sets — 1 or 2 ad sets (prospecting ± optional retention).
 *
 * @property {Economics} economics — CPA math + projections driving budget decisions.
 * @property {CohortSnapshot} cohort — Customer-cohort metrics used in structural decisions.
 * @property {ProductFocus} product_focus — Which product this plan advertises.
 *
 * @property {PlanAudit} audit — Why Phase 4 made the decisions it made.
 *   Used by Phase 5 UI to render plain-language explanations.
 */


// ──────────────────────────────────────────────────────────────────────────
// Objective + constraint
// ──────────────────────────────────────────────────────────────────────────

/**
 * Phase 4 V1 supports three Advantage+ Conversion objectives.
 * Traffic / Awareness / Engagement deferred — see PHASE-4-DEFERRED-SCOPE.md.
 *
 * @typedef {"OUTCOME_SALES" | "OUTCOME_LEADS" | "OUTCOME_APP_PROMOTION"} Objective
 */

/**
 * Constraint regime is cross-cutting — applies on top of any objective.
 * When SPECIAL_AD_CATEGORY, the constraint layer strips lookalikes from
 * targeting, forces advantage_audience = 1 everywhere, locks age 18–65,
 * and disallows interest exclusions.
 *
 * @typedef {"STANDARD" | "SPECIAL_AD_CATEGORY"} ConstraintRegime
 */


// ──────────────────────────────────────────────────────────────────────────
// Campaign
// ──────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} Campaign
 * @property {string} name — Human name for Ads Manager + plan brief.
 * @property {Objective} objective — Duplicated here because Meta campaign
 *   creation needs it at the campaign level. Matches the top-level objective.
 * @property {"AUCTION"} buying_type — Phase 4 V1 only supports auction buying.
 *   Reach & Frequency is deferred scope.
 * @property {"LOWEST_COST_WITHOUT_CAP"} bid_strategy — The default that
 *   qualifies for Advantage+ campaign budget state. Don't change without
 *   re-reading Meta's Advantage+ requirements.
 *
 * @property {"daily" | "lifetime"} budget_period — User's chosen budget cadence.
 * @property {number | null} daily_budget_cents — Set when budget_period = "daily".
 *   Campaign-level budget (CBO). Ad sets do NOT carry individual budgets.
 * @property {number | null} lifetime_budget_cents — Set when budget_period = "lifetime".
 *   Campaign-level lifetime budget. Requires start/end times.
 *
 * @property {Schedule} schedule — Start + end + computed duration.
 *
 * @property {AdvantagePlusState} expected_advantage_state — Which ADVANTAGE_PLUS_*
 *   state the campaign is configured to reach. Phase 8's push should verify
 *   the actual state post-creation and log if it differs.
 *
 * @property {PromotedObject | null} promoted_object — Pixel + event (Sales / Leads)
 *   or app reference (App). Null for campaigns without a tracked object
 *   (not applicable in Phase 4 V1 since all three objectives track).
 */

/**
 * @typedef {Object} Schedule
 * @property {string} start_date — ISO date (YYYY-MM-DD).
 * @property {string | null} end_date — ISO date or null for ongoing daily.
 * @property {number} duration_days — Computed end - start.
 */

/**
 * @typedef {"ADVANTAGE_PLUS_SALES" | "ADVANTAGE_PLUS_LEADS" | "ADVANTAGE_PLUS_APP"} AdvantagePlusState
 */

/**
 * Meta API's promoted_object shape. Different per objective.
 *
 *   Sales:  { pixel_id, custom_event_type: "PURCHASE" | "ADD_TO_CART" | ... }
 *   Leads (form): { page_id }
 *   Leads (website): { pixel_id, custom_event_type: "LEAD" }
 *   App:    { application_id, object_store_url, custom_event_type? }
 *
 * @typedef {Object} PromotedObject
 * @property {string | null} pixel_id
 * @property {string | null} custom_event_type
 * @property {string | null} page_id
 * @property {string | null} application_id
 * @property {string | null} object_store_url
 */


// ──────────────────────────────────────────────────────────────────────────
// Ad sets
// ──────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} AdSet
 * @property {"prospecting" | "retention"} role — Plain-language role,
 *   replaces the legacy audience_type ("cold" / "mixed" / etc.).
 * @property {string} name — Display name ("Prospecting — US", etc.).
 *
 * @property {number} budget_split_pct — 100 (single ad set) or 75 / 25 (split).
 *   Relative to campaign's daily/lifetime budget. Ad sets have no own budget.
 *
 * @property {OptimizationGoal} optimization_goal — Meta API enum value
 *   (e.g. "OFFSITE_CONVERSIONS", "LEAD_GENERATION", "APP_INSTALLS").
 * @property {"IMPRESSIONS"} billing_event — Phase 4 V1 always bills impressions.
 *
 * @property {OptimizationEvent} optimization_event — Which conversion event
 *   the ad set optimizes for. Output of Phase 2's computeOptimizationEvent
 *   cascade for Sales; fixed for Leads (LEAD) and App (per configured event).
 *
 * @property {Targeting} targeting — Geo + custom audiences + automation flags.
 *
 * @property {number} ads_per_ad_set — How many distinct ads this ad set
 *   should hold. From computeAdsPerAdSet(daily_ad_set_spend, target_cpa).
 */

/**
 * @typedef {(
 *   "OFFSITE_CONVERSIONS"  |  // Sales (pixel), Leads (website Lead)
 *   "LEAD_GENERATION"      |  // Leads (instant form)
 *   "QUALITY_LEAD"         |  // Leads with CRM-validated quality signal
 *   "APP_INSTALLS"         |  // App (install)
 *   "VALUE"                   // App (in-app purchase value optimization)
 * )} OptimizationGoal
 */

/**
 * @typedef {(
 *   "PURCHASE"      |  // Sales — primary event
 *   "ADD_TO_CART"   |  // Sales — cascade fallback
 *   "VIEW_CONTENT"  |  // Sales — cascade fallback
 *   "LEAD"          |  // Leads — primary event
 *   "INSTALL"       |  // App — install event
 *   "LINK_CLICK"       // Sales — deep-fallback when budget can't support conversion
 * )} OptimizationEvent
 */

/**
 * Ad set targeting. Produces the Meta `targeting` JSON directly (Phase 8
 * serializes this). Fields match Meta's API naming so push.js can pass
 * through without transformation.
 *
 * @typedef {Object} Targeting
 * @property {GeoLocations} geo_locations — Country / region / custom locations.
 * @property {AudienceRef[]} custom_audiences — Positive audience references.
 *   For prospecting: the lookalike ID (signal). For retention: past-customers.
 *   Can be empty when no signal is available.
 * @property {AudienceRef[]} excluded_custom_audiences — Exclusion audiences.
 *   For prospecting: past customers (avoid re-showing to existing buyers).
 *   For retention: empty (we WANT to target past customers).
 * @property {TargetingAutomation} targeting_automation — Advantage+ levers.
 * @property {AgeRange} age_range — Min/max age. Locked to 18–65 when
 *   constraint_regime is SPECIAL_AD_CATEGORY.
 */

/**
 * @typedef {Object} GeoLocations
 * @property {string[]} countries — ISO 2-letter codes. Always set.
 * @property {RegionRef[]} regions — Empty unless user picked states/regions.
 * @property {CustomLocation[]} custom_locations — Empty unless radius targeting.
 *   Disallowed under SAC_housing (min radius 15 miles in US).
 */

/**
 * @typedef {Object} RegionRef
 * @property {string} key — Meta region key (e.g. "3845" for US-CA).
 * @property {string} name — Human name (e.g. "California").
 */

/**
 * @typedef {Object} CustomLocation
 * @property {number} latitude
 * @property {number} longitude
 * @property {number} radius — Miles.
 * @property {"mile" | "kilometer"} distance_unit
 * @property {string} name — Display name (e.g. "Downtown Seattle").
 */

/**
 * @typedef {Object} AudienceRef
 * @property {string} id — Meta Custom Audience or LAL ID.
 * @property {string} name — For plan brief rendering.
 * @property {"past_customers" | "value_based_seed" | "lookalike_1pct"} role
 *   — Which Phase 3 audience this references. Informational; targeting
 *   doesn't care, but the UI does for explanation.
 */

/**
 * @typedef {Object} TargetingAutomation
 * @property {0 | 1} advantage_audience — 1 on prospecting, 0 on retention,
 *   1 forced when SAC. Critical for Advantage+ state qualification.
 */

/**
 * @typedef {Object} AgeRange
 * @property {number} min — 18 minimum. 18 under SAC.
 * @property {number} max — 65+ convention. Locked to 65 under SAC.
 */


// ──────────────────────────────────────────────────────────────────────────
// Economics + cohort
// ──────────────────────────────────────────────────────────────────────────

/**
 * All numeric reasoning Blot used to size the plan. UI renders these in
 * the "Show the math" section. Push uses target_cpa_cents to validate
 * budget_floor vs actual budget at push time.
 *
 * @typedef {Object} Economics
 * @property {number|null} price_cents — Advertised UNIT PRICE in cents (product
 *   truth). The ACQUISITION side (funnel CVR / event estimate) keys on this.
 * @property {number|null} aov_cents — TRUE basket AOV in cents (store/order
 *   average from order history or the owner). DISPLAY/CONTEXT only — inflated for
 *   a cold first purchase, so NEVER the break-even base. Null when unknown.
 * @property {number} revenue_per_order_cents — Per-order revenue the break-even /
 *   target-CPA / ROAS math multiplies. Defaults to price_cents (the unit price);
 *   a measured ad-attributed order value (Phase 2) or an explicit per-plan
 *   override can raise it above unit price (see AovProvenance). THE SoT for the
 *   value side — read via planRevenuePerOrderCents(). Was formerly stuffed into
 *   aov_cents; that field now holds the true basket AOV.
 * @property {number} margin_percent — Gross margin 0–100.
 * @property {number} target_cpa_cents — computeTargetCpa(revenue_per_order_cents, margin, 0.30).
 * @property {number} min_daily_budget_cents — ceil((target_cpa × 50) / 7).
 * @property {number} projected_weekly_conversions — (daily × 7) / target_cpa.
 * @property {number | null} expected_cpa_cents — Bayesian-blended prediction
 *   using industry benchmarks. Null when predictions unavailable.
 * @property {number} contribution_buffer_pct — 0.30 default; carried so the UI
 *   can explain "we reserved 30% contribution margin."
 * @property {AovProvenance} aov_provenance — Where aov_cents came from; drives
 *   the "From Past Meta · campaign X" badge in the plan brief.
 */

/**
 * @typedef {Object} AovProvenance
 * @property {"product_price" | "past_meta_campaign"} source
 * @property {string} [campaign_id] — Meta campaign ID, when source = past_meta_campaign.
 * @property {string} [campaign_name] — Display name, when source = past_meta_campaign.
 * @property {number} [sample] — Purchase count behind the AOV value.
 * @property {number} [window_days] — Lookback window of the underlying insights fetch.
 * @property {string} [synced_at] — ISO timestamp of the Meta insights fetch.
 */

/**
 * Product-cohort snapshot at the moment the plan was built. Captured so
 * the UI can explain WHY Blot decided to add a retention ad set (or not).
 * Drives the retention gate in computeAdSetCount.
 *
 * @typedef {Object} CohortSnapshot
 * @property {number} size — Count of customers in product cohort (bought this product ≥1 time).
 * @property {number} repeat_rate — ACCOUNT-WIDE: fraction of cohort with orders_count > 1.
 *   Used as strategic input to retention-ad-set gate. UI labels: "repeat across your store".
 * @property {number} avg_ltv_cents — ACCOUNT-WIDE: average total_spent_cents across cohort.
 *   Used as Value-Based LAL seed value. UI labels: "average lifetime value across your store".
 * @property {number} product_repeat_rate — PRODUCT-SCOPED: fraction of cohort who bought THIS product ≥2 times.
 *   Display only — NOT used for strategy decisions. UI labels: "bought this product again".
 * @property {number | null} product_aov_cents — PRODUCT-SCOPED: average revenue per product-containing order across cohort.
 *   Null when no priced line items. Display only.
 * @property {number | null} product_repeat_interval_days — PRODUCT-SCOPED: median days between consecutive repeat purchases of this product.
 *   Null when no repeaters or timestamps unavailable. Display only.
 * @property {number | null} match_count — Meta match count. Null at plan-draft; resolved at push time.
 * @property {AdSetCountDecision} ad_set_count_decision — The full decision
 *   output from computeAdSetCount.
 */

/**
 * Mirror of computeAdSetCount's return shape.
 *
 * @typedef {Object} AdSetCountDecision
 * @property {1 | 2} count
 * @property {boolean} retention_eligible
 * @property {AdSetCountReason} reason
 */

/**
 * @typedef {(
 *   "retention_justified" |
 *   "no_cohort"           |
 *   "low_repeat_rate"     |
 *   "small_cohort"        |
 *   "low_match_quality"   |
 *   "budget_insufficient"
 * )} AdSetCountReason
 */


// ──────────────────────────────────────────────────────────────────────────
// Product focus
// ──────────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} ProductFocus
 * @property {string} product_id — Shopify product ID (GID or numeric).
 * @property {string} name
 * @property {number} price_cents — Unit price of the product. Used for product
 *   display only. Per-order revenue (which can differ from unit price under
 *   bundles/discounts/multi-item carts) lives at economics.aov_cents.
 * @property {number} margin_percent
 * @property {string | null} image_url — For plan brief rendering.
 * @property {string | null} landing_page_url — For ad CTA link.
 */


// ──────────────────────────────────────────────────────────────────────────
// Audit trail
// ──────────────────────────────────────────────────────────────────────────

/**
 * Machine-readable audit trail — every non-trivial decision with inputs,
 * output, and a plain-language reason code. Phase 5 UI uses this to render
 * "Why did Blot do X?" explanations. Phase 9 iteration loop uses it to
 * learn which decisions panned out.
 *
 * @typedef {Object} PlanAudit
 * @property {AuditEntry[]} entries
 */

/**
 * @typedef {Object} AuditEntry
 * @property {string} key — e.g. "ad_set_count", "optimization_event",
 *   "constraint_regime", "ads_per_ad_set.prospecting".
 * @property {*} inputs — The deterministic inputs this decision used.
 * @property {*} output — What Blot chose.
 * @property {string} reason_code — Machine-readable reason
 *   (e.g. "retention_justified", "b2b_high_cpa", "shopify_cohort_strong").
 * @property {string} explanation — Plain-language explanation for the UI.
 */


// ──────────────────────────────────────────────────────────────────────────
// Example shape (for reference — not exported)
// ──────────────────────────────────────────────────────────────────────────

/*
const EXAMPLE_PLAN_DATA = {
  plan_version: "4.0",
  built_at: "2026-04-23T18:42:00.000Z",

  objective: "OUTCOME_SALES",
  constraint_regime: "STANDARD",
  special_ad_categories: [],

  campaign: {
    name: "Acme Candles — Winter Collection",
    objective: "OUTCOME_SALES",
    buying_type: "AUCTION",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    budget_period: "daily",
    daily_budget_cents: 50000,           // $500/day
    lifetime_budget_cents: null,
    schedule: {
      start_date: "2026-04-25",
      end_date: "2026-05-09",
      duration_days: 14,
    },
    expected_advantage_state: "ADVANTAGE_PLUS_SALES",
    promoted_object: {
      pixel_id: "123456789",
      custom_event_type: "PURCHASE",
      page_id: null,
      application_id: null,
      object_store_url: null,
    },
  },

  ad_sets: [
    {
      role: "prospecting",
      name: "Prospecting — US",
      budget_split_pct: 75,
      optimization_goal: "OFFSITE_CONVERSIONS",
      billing_event: "IMPRESSIONS",
      optimization_event: "PURCHASE",
      targeting: {
        geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
        custom_audiences: [
          { id: "6012345678901", name: "Blot — Acme Customers 1% LAL", role: "lookalike_1pct" },
        ],
        excluded_custom_audiences: [
          { id: "6012345678902", name: "Blot — Acme Customers", role: "past_customers" },
        ],
        targeting_automation: { advantage_audience: 1 },
        age_range: { min: 18, max: 65 },
      },
      ads_per_ad_set: 25,
    },
    {
      role: "retention",
      name: "Retention — Past Customers",
      budget_split_pct: 25,
      optimization_goal: "OFFSITE_CONVERSIONS",
      billing_event: "IMPRESSIONS",
      optimization_event: "PURCHASE",
      targeting: {
        geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
        custom_audiences: [
          { id: "6012345678902", name: "Blot — Acme Customers", role: "past_customers" },
        ],
        excluded_custom_audiences: [],
        targeting_automation: { advantage_audience: 0 },
        age_range: { min: 18, max: 65 },
      },
      ads_per_ad_set: 15,
    },
  ],

  economics: {
    aov_cents: 4500,
    margin_percent: 55,
    target_cpa_cents: 1733,                 // $17.33
    min_daily_budget_cents: 12378,          // ~$124/day per ad set
    projected_weekly_conversions: 202,
    expected_cpa_cents: 1900,
    contribution_buffer_pct: 0.30,
  },

  cohort: {
    size: 1450,
    repeat_rate: 0.34,
    avg_ltv_cents: 8200,
    ad_set_count_decision: {
      count: 2,
      retention_eligible: true,
      reason: "retention_justified",
    },
  },

  product_focus: {
    product_id: "gid://shopify/Product/789",
    name: "Blackthorn Candle",
    price_cents: 4500,
    margin_percent: 55,
    image_url: "https://...",
    landing_page_url: "https://acme.com/products/blackthorn",
  },

  audit: {
    entries: [
      {
        key: "objective",
        inputs: { user_intent: "sales", pixel_connected: true },
        output: "OUTCOME_SALES",
        reason_code: "sales_with_pixel",
        explanation: "You chose a sales goal and your Meta pixel is active. Full Advantage+ Sales path.",
      },
      {
        key: "target_cpa_cents",
        inputs: { aov_cents: 4500, margin_percent: 55, buffer_pct: 0.30 },
        output: 1733,
        reason_code: "aov_margin_buffer",
        explanation: "We aim for $17.33 CPA — 70% of your gross margin per sale. Reserves 30% contribution.",
      },
      {
        key: "ad_set_count",
        inputs: {
          cohort_size: 1450, repeat_rate: 0.34,
          daily_budget_cents: 50000, target_cpa_cents: 1733,
        },
        output: { count: 2, retention_eligible: true },
        reason_code: "retention_justified",
        explanation:
          "Your product has 1,450 customers with a 34% repeat rate. Retention is economically justified, and your $500/day supports both prospecting and retention through Meta's learning phase.",
      },
      {
        key: "optimization_event",
        inputs: { daily_budget_cents: 50000, target_cpa_cents: 1733 },
        output: "PURCHASE",
        reason_code: "weekly_conv_above_50",
        explanation:
          "At $500/day and $17.33 CPA, you'll generate ~202 purchases per week — well above Meta's 50-event learning threshold.",
      },
      {
        key: "ads_per_ad_set.prospecting",
        inputs: { daily_ad_set_spend_cents: 37500, target_cpa_cents: 1733 },
        output: 25,
        reason_code: "budget_tier_250_500",
        explanation: "At $375/day for prospecting, 25 distinct ads gives Andromeda the creative diversity it rewards.",
      },
    ],
  },
};
*/


// ──────────────────────────────────────────────────────────────────────────
// Runtime helpers (exported)
// ──────────────────────────────────────────────────────────────────────────

/** Current plan schema version produced by Phase 4. */
export const PLAN_VERSION = "4.0";

/** v5 plan schema version. */
export const PLAN_VERSION_V5 = "5.0";

/**
 * Default v5 funnel taxonomy (master doc Section 5).
 *
 * No longer the ONLY value — signup-led businesses carry `saas_signup_v1`.
 * The plan's actual id is resolved per product by resolveFunnelTaxonomyId and
 * stamped on plan_data.funnel_taxonomy_id; this constant is only the fallback
 * for plans that predate the second taxonomy.
 *
 * @see src/lib/ads/plan/v5/funnelTaxonomy.constants.js
 */
export const FUNNEL_TAXONOMY_V5 = "ecom_dtc_v1";

/**
 * v5 top-level required keys (added to plan_data alongside the v4 fields,
 * which stay for backward compat per master doc Section 3).
 *
 * @typedef {Object} V5PlanDataAdditive
 * @property {"5.0"} plan_version
 * @property {number} version — increments on regeneration / pre-push backfill
 * @property {string} objective — a Meta ODAX objective (OUTCOME_SALES, OUTCOME_LEADS, ...)
 * @property {string} business_model — inferBusinessModel result (product | saas | service | ...)
 * @property {"ecom_dtc_v1"|"saas_signup_v1"} funnel_taxonomy_id — see resolveFunnelTaxonomyId
 * @property {ConstraintRegime} constraint_regime
 * @property {PlaybookVersions} playbook_versions
 * @property {SourceInputsSnapshot} source_inputs_snapshot
 * @property {Hypothesis} hypothesis
 * @property {TestStructure} test_structure
 * @property {{ ad_sets: AudienceAdSet[] }} audience
 * @property {BranchPoint[]} branch_points
 * @property {Ownership} ownership
 * @property {Restraint[]} restraint
 *
 * @typedef {Object} PlaybookVersions
 * @property {string} funnelTaxonomy
 * @property {string} diagnosticTree
 * @property {string} killScale
 * @property {string} fatigue
 * @property {string} profitability
 * @property {string} benchmarks_data
 *
 * @typedef {Object} SourceInputsSnapshot
 * @property {string|null} industry
 * @property {string|null} sub_niche
 * @property {string|null} business_model
 * @property {number|null} aov_cents
 * @property {number|null} margin_percent
 * @property {string|null} pixel_id
 * @property {{ countries: string[], states: string[] }} geo
 * @property {string} snapshot_at — ISO timestamp
 *
 * @typedef {Object} Hypothesis
 * @property {TargetCpaBand} target_cpa_band
 * @property {ExpectedFunnelBand[]} expected_funnel_bands — DEPRECATED 2026-05-26. Use expected_bands instead. Removed in v5.1 after consumers migrate.
 * @property {ExpectedBand[]} expected_bands — Unified band catalog (15 entries: 6 stage + 2 delivery + 2 creative + 2 intent + 3 revenue). Replaces expected_funnel_bands. Consumers filter by `kind` for funnel chart, look up by `metric` for diagnostic anchors.
 * @property {ProfitabilityVerdict} profitability_verdict
 * @property {ExpectedUnitEconomics} expected_unit_economics
 *
 * @typedef {Object} TargetCpaBand
 * @property {number} low_cents
 * @property {number} high_cents
 * @property {number} point_estimate_cents
 * @property {SourceAttribution} source
 * @property {"high"|"moderate"|"low"} confidence
 * @property {{ campaigns: number, events: number }} data_volume
 *
 * @typedef {Object} ExpectedFunnelBand — DEPRECATED 2026-05-26. Use ExpectedBand instead.
 * @property {"impression"|"hook"|"click"|"lpv"|"atc"|"purchase"} stage
 * @property {number|null} low_pct
 * @property {number|null} high_pct
 * @property {SourceAttribution} source
 * @property {"high"|"moderate"|"low"} confidence
 * @property {Object} data_volume
 * @property {string[]} requires
 *
 * @typedef {("stage"|"delivery"|"creative"|"intent"|"revenue")} BandKind
 *
 * @typedef {("tier1_product_learnings"|"tier1_brand_aggregate"|"tier2_llm_research"|"tier3_unavailable")} BandTier
 *
 * @typedef {Object} ExpectedBand — Unified band entry, kind-tagged. Source of truth replacing ExpectedFunnelBand.
 * @property {BandKind} kind — Which conceptual bucket the metric belongs to. Consumers filter by this (e.g. funnel chart shows `kind === "stage"`).
 * @property {string} metric — Machine key, unique across catalog (e.g. "cpm", "hook", "ic_per_atc"). Diagnostic branches look up bands by this key.
 * @property {string} display_name — Human label.
 * @property {("count"|"rate_pct"|"cost_usd"|"ratio"|"currency_cents")} unit — How to render + reason about the band value.
 * @property {number|null} low — Lower bound. Null when band is unavailable (tier3) or insufficient signal.
 * @property {number|null} high — Upper bound.
 * @property {number|null} point — Optional point estimate.
 * @property {BandSource} source — Tier provenance + attribution + (for tier2) cited sources.
 * @property {("high"|"moderate"|"low")} confidence — Computed deterministically from the tier's evidence strength.
 * @property {{ campaigns?: number, ads?: number, events?: number }} data_volume — Sample size behind the band.
 * @property {string[]} requires — Observability prerequisites (e.g. "pixel_installed", "shopify_or_woo_connected").
 * @property {Object} [applies_to] — Optional gate (e.g. `{ creative_format: ["video"] }` for hook + hold_rate).
 *
 * @typedef {Object} BandSource
 * @property {BandTier} tier — Which tier of the cascade answered.
 * @property {string} tier_label — Human label (e.g. "Your past campaigns for this product", "AI research with cited sources").
 * @property {string} attribution_text — Plain-language explanation rendered in the plan brief.
 * @property {string|null} evidence_link — Internal navigation link (campaigns panel) or external URL.
 * @property {Array<{name: string, url: string, date?: string, value?: string}>} [cited_sources] — Populated when tier === "tier2_llm_research". Each source has the LLM-extracted citation.
 *
 * @typedef {Object} SourceAttribution
 * @property {"L1"|"L2"|"L3"|"L4"|"L5"|"L6"|"L7"} layer
 * @property {string} layer_name
 * @property {string} attribution_text
 * @property {string|null} evidence_link
 *
 * @typedef {Object} ProfitabilityVerdict
 * @property {"strong"|"tight"|"weak"|"unknown"} state — `unknown` when the campaign
 *   could not be PRICED at all (a lead nobody has valued, or an attention objective
 *   with no sale behind it). Distinct from `weak`, which is a judgment: one says the
 *   numbers were run and came out bad, the other says the number that decides it is
 *   missing. The owner can act immediately on the second and not at all on the first.
 * @property {number|null} expected_roas
 * @property {number|null} break_even_roas
 * @property {number|null} gap_pct
 * @property {string} reasoning
 * @property {Array<Object>} alternatives
 *
 * @typedef {Object} ExpectedUnitEconomics
 * @property {number} aov_cents
 * @property {number} margin_percent
 * @property {number} gross_per_sale_cents
 * @property {number} target_cpa_cents
 * @property {number} expected_profit_per_sale_cents
 * @property {number|null} ltv_cents
 * @property {number|null} ltv_to_cac_ratio
 * @property {boolean} cohort_data_available
 *
 * @typedef {Object} TestStructure
 * @property {"A_multi_ad_single_adset"|"B_multi_adset_within_asc"} structure_option
 * @property {number} campaign_count
 * @property {number} ad_set_count
 * @property {number} ad_count
 * @property {number} angles_planned
 * @property {Array<Object>} angles_under_test — populated at approve-creatives from creative_experiments
 * @property {Object} significance_thresholds
 * @property {Object} minimum_data_window
 *
 * @typedef {Object} AudienceAdSet
 * @property {string} ad_set_id_local
 * @property {"prospecting"|"retention"} role
 * @property {number} budget_split_pct
 * @property {ExpectedFunnelBand[]} expected_funnel_bands
 * @property {Object} targeting
 * @property {string} optimization_event
 * @property {string} optimization_event_source
 *
 * @typedef {Object} BranchPoint
 * @property {string} branch_id
 * @property {string} trigger_rule — empty until Phase F evaluation
 * @property {string} playbook_ref
 * @property {Array} alternatives
 * @property {Array} deterministic_diagnostics
 * @property {string} user_action
 *
 * @typedef {Object} Ownership
 * @property {string[]} blot_recommends_proactively
 * @property {string[]} user_initiates_only
 *
 * @typedef {Object} Restraint
 * @property {string} not_doing
 * @property {string} reason — LLM cosmetic
 * @property {Object} revisit_at
 */

/** Objectives with a live plan builder (routeObjective dispatches these). */
export const SUPPORTED_OBJECTIVES = Object.freeze([
  "OUTCOME_SALES",
  "OUTCOME_LEADS",
  "OUTCOME_APP_PROMOTION",
  "OUTCOME_TRAFFIC",
  "OUTCOME_ENGAGEMENT",
  "OUTCOME_AWARENESS",
]);

/** Constraint regimes. */
export const CONSTRAINT_REGIMES = Object.freeze({
  STANDARD: "STANDARD",
  SPECIAL_AD_CATEGORY: "SPECIAL_AD_CATEGORY",
});

/** Objective → Advantage+ state mapping. */
export const ADVANTAGE_STATE_BY_OBJECTIVE = Object.freeze({
  OUTCOME_SALES: "ADVANTAGE_PLUS_SALES",
  OUTCOME_LEADS: "ADVANTAGE_PLUS_LEADS",
  OUTCOME_APP_PROMOTION: "ADVANTAGE_PLUS_APP",
  // Upper-funnel objectives don't have a branded Advantage+ campaign type; they
  // use Advantage+ audience (broad targeting automation). Display/expected-state
  // value — the actual Meta delivery config is set at push time.
  OUTCOME_TRAFFIC: "ADVANTAGE_AUDIENCE",
  OUTCOME_ENGAGEMENT: "ADVANTAGE_AUDIENCE",
  OUTCOME_AWARENESS: "ADVANTAGE_AUDIENCE",
});

/** Ad set role enum. */
export const AD_SET_ROLE = Object.freeze({
  PROSPECTING: "prospecting",
  RETENTION: "retention",
});

/**
 * Minimal runtime shape check — verifies a plan_data object has the top-level
 * fields the schema requires. Returns an array of missing-field paths (empty
 * when valid). Keep this cheap; deep validation lives in tests.
 *
 * @param {any} planData
 * @returns {string[]} missing-field paths
 */
export function validatePlanDataShape(planData) {
  const missing = [];
  if (!planData || typeof planData !== "object") return ["(root is not an object)"];
  const required = [
    "plan_version",
    "objective",
    "constraint_regime",
    "special_ad_categories",
    "campaign",
    "ad_sets",
    "economics",
    "cohort",
    "product_focus",
    "audit",
  ];
  for (const key of required) {
    if (!(key in planData)) missing.push(key);
  }
  // Canonical ad sets live under campaigns[]; flat ad_sets is the legacy
  // duplicate. Flag empty only when a structure container exists but flattens
  // to zero ad sets (a bare draft with neither container is not flagged here).
  if (
    (Array.isArray(planData.ad_sets) || Array.isArray(planData.campaigns)) &&
    getAdSetsFromPlan(planData).length === 0
  ) {
    missing.push("ad_sets (empty — must contain 1 or 2)");
  }
  if (planData.plan_version && planData.plan_version !== PLAN_VERSION && planData.plan_version !== PLAN_VERSION_V5) {
    missing.push(`plan_version (expected ${PLAN_VERSION} or ${PLAN_VERSION_V5}, got ${planData.plan_version})`);
  }
  return missing;
}

/**
 * Minimal runtime shape check for v5 plan_data. Returns missing-field paths.
 * v5 adds the additive top-level keys defined in V5PlanDataAdditive; v4
 * fields stay required for backward compat per master doc Section 3.
 *
 * @param {any} planData
 * @returns {string[]} missing-field paths
 */
export function validateV5PlanDataShape(planData) {
  const missing = validatePlanDataShape(planData);
  if (!planData || typeof planData !== "object") return missing;
  if (planData.plan_version !== PLAN_VERSION_V5) return missing;
  const v5Required = [
    "version", "business_model", "funnel_taxonomy_id",
    "playbook_versions", "source_inputs_snapshot",
    "hypothesis", "test_structure", "audience",
    "branch_points", "ownership", "restraint",
  ];
  for (const key of v5Required) if (!(key in planData)) missing.push(key);
  if (planData.audience && !Array.isArray(planData.audience.ad_sets)) missing.push("audience.ad_sets");
  if (Array.isArray(planData.branch_points) && planData.branch_points.length !== 11) {
    missing.push(`branch_points (expected 11, got ${planData.branch_points.length})`);
  }
  // Path C: hypothesis must carry `expected_bands` (unified shape, kind-tagged).
  // Old `expected_funnel_bands` is deprecated; consumers read from expected_bands.
  if (planData.hypothesis && !Array.isArray(planData.hypothesis.expected_bands)) {
    missing.push("hypothesis.expected_bands");
  }
  return missing;
}
