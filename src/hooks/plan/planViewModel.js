import { PLAN_VERSION, PLAN_VERSION_V5 } from "@/lib/ads/plan/planDataSchema";
import { getPlanProduct } from "@/lib/ads/plan/planAccessors";

/**
 * View-model layer for Phase 4 v4.0 + v5 plan_data. Pure functions — safe to
 * call from hooks, server components, or tests. Camel-cased output for React
 * ergonomics; the underlying plan_data stays snake_case (DB convention).
 *
 * v5 plans carry all v4 fields (campaign, ad_sets_v4, economics, cohort,
 * product, audit) for backward compat per master doc Section 3, so the v4
 * view model renders them unchanged. The native v5 surfaces (hypothesis,
 * test_structure, audience.ad_sets, branch_points, ownership, restraint,
 * source_inputs_snapshot, playbook_versions) are returned by buildV5ViewModel
 * and rendered by the Phase C UI.
 */

export function isV4Plan(pd) {
  // Accept v5 too — v5 plans carry the v4 fragment additively for backward compat.
  return pd?.plan_version === PLAN_VERSION || pd?.plan_version === PLAN_VERSION_V5;
}

export function isV5Plan(pd) {
  return pd?.plan_version === PLAN_VERSION_V5;
}

/** Look up an audit entry by its key (e.g. "ad_set_count", "objective"). */
export function getAuditEntry(pd, key) {
  const entries = pd?.audit?.entries;
  if (!Array.isArray(entries)) return null;
  return entries.find((e) => e?.key === key) || null;
}

/** Find an ad set by role ("prospecting" | "retention"). */
export function getAdSetByRole(pd, role) {
  const adSets = pd?.ad_sets_v4;
  if (!Array.isArray(adSets)) return null;
  return adSets.find((a) => a?.role === role) || null;
}

/**
 * Returns the v4 view-model, or null when plan_data isn't v4. The shape is
 * the contract Phase 5 UI components will read against.
 */
export function buildV4ViewModel(pd) {
  if (!isV4Plan(pd)) return null;

  const campaign = pd.campaign || {};
  const economics = pd.economics || {};
  const cohort = pd.cohort || {};
  const product = getPlanProduct(pd) || {};
  const adSets = Array.isArray(pd.ad_sets_v4) ? pd.ad_sets_v4 : [];

  const prospecting = adSets.find((a) => a?.role === "prospecting") || null;
  const retention = adSets.find((a) => a?.role === "retention") || null;

  const durationDays = campaign.schedule?.duration_days ?? null;
  const dailyCents = deriveDailyCents(campaign, durationDays);
  const totalSpendCents = dailyCents != null && durationDays != null
    ? dailyCents * durationDays
    : null;
  // Single-source format for the header line. Three flavors:
  //   - duration set + daily budget → "14-day plan · $500/day"
  //   - no end date (ongoing) + daily budget → "$500/day, runs until paused"
  //   - lifetime budget without daily breakdown → "$7,000 lifetime over 14 days"
  const scheduleLabel = formatScheduleLabel({
    durationDays,
    dailyCents,
    lifetimeBudgetCents: campaign.lifetime_budget_cents ?? null,
  });

  return {
    planVersion: pd.plan_version,
    builtAt: pd.built_at || null,
    objective: pd.objective || null,
    constraintRegime: pd.constraint_regime || "STANDARD",
    specialAdCategories: pd.special_ad_categories || [],
    isSpecialAdCategory: pd.constraint_regime === "SPECIAL_AD_CATEGORY",

    campaign: {
      name: campaign.name || null,
      objective: campaign.objective || null,
      buyingType: campaign.buying_type || null,
      bidStrategy: campaign.bid_strategy || null,
      budgetPeriod: campaign.budget_period || null,
      dailyBudgetCents: campaign.daily_budget_cents ?? null,
      lifetimeBudgetCents: campaign.lifetime_budget_cents ?? null,
      schedule: campaign.schedule || null,
      advantageState: campaign.expected_advantage_state || null,
      promotedObject: campaign.promoted_object || null,
    },

    adSets,
    prospecting,
    retention,
    retentionEnabled: !!retention,
    adSetCount: adSets.length,

    // Surfaces feeding getAdAndAngleCounts. Without these on the vm,
    // StrategyParagraph's shim fed null to the helper and the helper's
    // 0 → fallback path in StrategyParagraph fabricated angle counts
    // ("5 angles") that disagreed with what CreativeTab + creativePhase
    // server-side both correctly derived.
    creativeCapacity: pd.creative_capacity || null,
    testStructure: pd.test_structure || null,

    economics: {
      // aovCents = TRUE basket AOV (display only). revenuePerOrderCents = the
      // break-even base (unit price by default); target_cpa is already derived
      // from it at write time, so this is here for consumers that recompute.
      aovCents: economics.aov_cents ?? null,
      revenuePerOrderCents: economics.revenue_per_order_cents ?? economics.aov_cents ?? null,
      marginPercent: economics.margin_percent ?? null,
      targetCpaCents: economics.target_cpa_cents ?? null,
      minDailyBudgetCents: economics.min_daily_budget_cents ?? null,
      projectedWeeklyConversions: economics.projected_weekly_conversions ?? null,
      expectedCpaCents: economics.expected_cpa_cents ?? null,
      contributionBufferPct: economics.contribution_buffer_pct ?? null,
    },

    cohort: {
      size: cohort.size ?? null,
      repeatRate: cohort.repeat_rate ?? null,
      avgLtvCents: cohort.avg_ltv_cents ?? null,
      productRepeatRate: cohort.product_repeat_rate ?? null,
      productAovCents: cohort.product_aov_cents ?? null,
      productRepeatIntervalDays: cohort.product_repeat_interval_days ?? null,
      matchCount: cohort.match_count ?? null,
      adSetCountDecision: cohort.ad_set_count_decision || null,
    },

    product: {
      productId: product.product_id || null,
      name: product.name || null,
      priceCents: product.price_cents ?? null,
      marginPercent: product.margin_percent ?? null,
      imageUrl: product.image_url || null,
      landingPageUrl: product.landing_url || null,
    },

    audit: pd.audit?.entries || [],

    durationDays,
    dailyCents,
    totalSpendCents,
    scheduleLabel,
  };
}

/**
 * Plain-language schedule line for the brief header. Returns the right phrase
 * for daily-with-end, ongoing-daily, and lifetime-budget cases. All three are
 * valid v4 plans.
 */
function formatScheduleLabel({ durationDays, dailyCents, lifetimeBudgetCents }) {
  const dailyDollars = dailyCents != null ? Math.round(dailyCents / 100) : null;
  if (dailyDollars != null && durationDays != null && durationDays > 0) {
    return `${durationDays}-day plan · $${dailyDollars.toLocaleString()}/day`;
  }
  if (dailyDollars != null) {
    return `$${dailyDollars.toLocaleString()}/day, runs until you pause`;
  }
  if (lifetimeBudgetCents != null && durationDays != null && durationDays > 0) {
    const totalDollars = Math.round(lifetimeBudgetCents / 100);
    return `$${totalDollars.toLocaleString()} total over ${durationDays} days`;
  }
  return null;
}

/**
 * Derive a per-day cents number from a v4 campaign block. Handles both
 * daily and lifetime budget periods. Returns null when the data isn't
 * sufficient (e.g. lifetime budget without a duration).
 */
function deriveDailyCents(campaign, durationDays) {
  if (campaign.daily_budget_cents != null) return campaign.daily_budget_cents;
  if (campaign.lifetime_budget_cents != null && durationDays && durationDays > 0) {
    return Math.round(campaign.lifetime_budget_cents / durationDays);
  }
  return null;
}

/**
 * v5 view-model. Returns null when plan_data isn't v5. Pure — no DB calls.
 * Camel-cases the snake_case plan_data shape; preserves nested arrays as-is
 * so consumers can map over them. Missing fields surface as null (not
 * undefined) so JSON shape stays predictable.
 *
 * Two generations of v5 plan_data coexist on disk:
 *   - "first-wave" v5 — the doc-driven shape with nested `hypothesis`,
 *     `test_structure`, `audience.ad_sets`, `branch_points`, `ownership`,
 *     `restraint`, `playbook_versions`, `source_inputs_snapshot`.
 *   - "strategist v5" (current) — written by llmPlanToPlanData. Flat
 *     top-level fields: `campaigns[]`, `restraint_reasons[]`,
 *     `decision_notes[]`, `target_cpa_cents`, `break_even_cpa_cents`,
 *     `expected_cpa_cents`, `product_focus`, `schedule`.
 *
 * We expose both shape families. Consumers that need new-schema surfaces
 * read `campaigns / decisionNotes / restraintReasons / targetCpaCents / ...`;
 * legacy v5 readers keep reading `hypothesis / testStructure /
 * audienceAdSets / ...`. Whichever generation produced the plan, the other
 * set surfaces as null / [] without crashing.
 */
export function buildV5ViewModel(pd) {
  if (!isV5Plan(pd)) return null;

  const audienceAdSets = Array.isArray(pd?.audience?.ad_sets) ? pd.audience.ad_sets : [];
  const branchPoints = Array.isArray(pd?.branch_points) ? pd.branch_points : [];
  const restraint = Array.isArray(pd?.restraint) ? pd.restraint : [];
  const campaigns = Array.isArray(pd?.campaigns) ? pd.campaigns : [];
  const decisionNotes = Array.isArray(pd?.decision_notes) ? pd.decision_notes : [];
  const restraintReasons = Array.isArray(pd?.restraint_reasons) ? pd.restraint_reasons : [];

  return {
    planVersion: pd.plan_version,
    version: pd.version ?? null,
    objective: pd.objective || null,
    businessModel: pd.business_model || null,
    funnelTaxonomyId: pd.funnel_taxonomy_id || null,
    constraintRegime: pd.constraint_regime || "STANDARD",
    isSpecialAdCategory: pd.constraint_regime === "SPECIAL_AD_CATEGORY"
      || pd.constraint_regime === "special_ad_category",
    specialAdCategories: Array.isArray(pd?.special_ad_categories) ? pd.special_ad_categories : [],

    // First-wave v5 surfaces (legacy)
    playbookVersions: pd.playbook_versions || null,
    sourceInputsSnapshot: pd.source_inputs_snapshot || null,
    hypothesis: pd.hypothesis || null,
    testStructure: pd.test_structure || null,
    audienceAdSets,
    branchPoints,
    ownership: pd.ownership || null,
    restraint,

    // Strategist-v5 surfaces (current llmPlanToPlanData output)
    campaigns,
    restraintReasons,
    decisionNotes,
    targetCpaCents: pd.target_cpa_cents ?? null,
    breakEvenCpaCents: pd.break_even_cpa_cents ?? null,
    expectedCpaCents: pd.expected_cpa_cents ?? null,
    expectedCpaConfidence: pd.expected_cpa_confidence ?? null,
    expectedCpaSource: pd.expected_cpa_source ?? null,
    productFocus: pd.product_focus || null,
    subNiche: pd.sub_niche || null,
    schedule: pd.schedule || null,
    dailyBudgetCents: pd.daily_budget_cents ?? null,
    budgetCents: pd.budget_cents ?? null,
    budgetPeriod: pd.budget_period || null,
  };
}
