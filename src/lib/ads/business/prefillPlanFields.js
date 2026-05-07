/**
 * Pre-fill deterministic plan fields from intake answers + brand kit.
 * These fields are facts (not AI-generated) and should be passed to
 * propose_plan_document exactly as computed.
 *
 * SHOPIFY DATA BOUNDARIES
 * Safe to use from Shopify/brandKit:
 *   - product price, margin, discount patterns: YES
 *   - business_name, website_url, industry: YES
 *   - target_audience: YES
 *
 * NOT safe to attribute to Meta (never use for plan fields):
 *   - AOV from Shopify (orders include organic, email, social, etc.)
 *   - Conversion rate from Shopify (all traffic, not Meta-specific)
 *   - Sales volume from Shopify (no channel attribution)
 * Pixel data is the source of truth for Meta ad performance.
 */

import { inferUserGoal } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { computeBudgetBreakdown, parseBudgetInput } from "./budgetComputation";
import { computePhasedPlan } from "@/playbooks/budgetPacingPlaybook";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";
import { computeProfitabilityCheck, extractBenchmarkMetrics } from "./profitabilityCheck";
import { resolveCalibratedMetrics } from "./rollupMetricsFromCampaigns";
import { buildAudienceConfig } from "./audienceStrategy";
import { BLOT_TO_META, META_TO_BLOT } from "./objectiveMapping";
import { applyProductLearnings } from "./applyProductLearnings";
import { resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";
import { routeObjective, UnsupportedObjectiveError } from "@/lib/ads/plan/routeObjective";
import { applyConstraintRegime } from "@/lib/ads/plan/applyConstraintRegime";
import { PLAN_VERSION, PLAN_VERSION_V5, FUNNEL_TAXONOMY_V5, CONSTRAINT_REGIMES } from "@/lib/ads/plan/planDataSchema";
import { computeAdSetCount } from "./computeAdSetCount";
import { buildSourceInputsSnapshot } from "@/lib/ads/plan/v5/buildSourceInputsSnapshot";
import { buildPlaybookVersions } from "@/lib/ads/plan/v5/buildPlaybookVersions";
import { buildHypothesis } from "@/lib/ads/plan/v5/buildHypothesis";
import { buildTestStructure, learningFloorCents } from "@/lib/ads/plan/v5/buildTestStructure";
import { buildAudienceAdSets } from "@/lib/ads/plan/v5/buildAudienceAdSets";
import { buildExpectedFunnelBands } from "@/lib/ads/plan/v5/buildExpectedFunnelBands";
import { buildBranchPoints } from "@/lib/ads/plan/v5/buildBranchPoints";
import { buildOwnership, buildRestraint } from "@/lib/ads/plan/v5/buildRestraintAndOwnership";
import { V5_ELIGIBLE_PRODUCT_TYPES, normalizeProductType } from "@/constants/productTypes";

// Intake goal labels → Meta objective keys
const GOAL_TO_META = {
  sales: "OUTCOME_SALES",
  leads: "OUTCOME_LEADS",
  traffic: "OUTCOME_TRAFFIC",
  awareness: "OUTCOME_AWARENESS",
  engagement: "OUTCOME_ENGAGEMENT",
};

const PRODUCT_FOCUS_BY_MODEL = {
  product: "Selected products",
  service: "Selected services",
  mixed: "Selected offerings",
  saas: "Selected products",
  creator: "Selected content",
  nonprofit: "Selected programs",
};

const DEFAULT_MARGIN_BY_MODEL = {
  product: 40,
  service: 50,
  mixed: 40,
  saas: 60,
  creator: 50,
  nonprofit: null,
};

/**
 * Thin wrapper around resolveCalibratedMetrics — uses pre-resolved benchmarks
 * from the 3-layer hierarchy if available, falls back to extractBenchmarkMetrics.
 */
function resolveMetrics({ planCalibrated, industryBenchmarks, currentObjective, resolvedBenchmarks }) {
  // Phase 4: prefer pre-resolved benchmarks (platform > industry > cross-industry)
  const industryMetrics = resolvedBenchmarks
    ? { cpmCents: resolvedBenchmarks.cpmCents, ctrPct: resolvedBenchmarks.ctrPct, cvrPct: resolvedBenchmarks.cvrPct }
    : extractBenchmarkMetrics(industryBenchmarks);
  return resolveCalibratedMetrics({
    planCalibrated,
    industryMetrics,
    currentObjective,
  });
}

/**
 * @param {Object} answers - Intake answers keyed by question
 * @param {Object} [brandKit] - Brand kit data
 * @param {Object} [options] - Caller-provided overrides
 * @param {Object} [options.calibratedMetrics] - Pre-computed metrics from past campaigns (this run)
 * @param {boolean} [options.hasPixel] - Whether active Meta pixel exists
 * @param {Object} [options.resolvedPixel] - { id, name } from pixel resolution (Phase 5)
 * @param {Object} [options.retargetingPool] - { audienceId, approximateCount } from WCA (Phase 5)
 * @returns {Object} Pre-filled fields for propose_plan_document
 */
function deriveExperienceLevel(pastCampaigns, pastLearnings) {
  const count = pastLearnings?.length || pastCampaigns?.length || 0;
  if (count >= 5) return "experienced";
  if (count >= 3) return "intermediate";
  return "new";
}

export function prefillPlanFields(answers, brandKit, options = {}) {
  // business_model_override is set when the user acknowledged an industry vs
  // product_type conflict at intake (IntakeIndustryProductConflictCard). When
  // present, it's the user's explicit signal of how this campaign should be
  // treated — trust it over industry-derived inference for downstream model
  // decisions (objective recommendations, plan structure).
  const inferredModel = inferBusinessModel(brandKit);
  const businessModelOverride = answers.business_model_override || null;
  const model = businessModelOverride || inferredModel;

  // Objective resolution. The active intake flow has NO user-facing goal step —
  // Blot picks the objective via intakeData.recommendations.suggestedObjective,
  // which the confirm step submits as `answers.objective`. Read that first. Only
  // fall back to legacy `answers.goal`-derivation for tests / dead code paths.
  const goalRaw = answers.goal?.value || answers.goal?.label || "";
  let metaObjective;
  let inferredGoal;
  if (answers.objective) {
    // Confirm step set this — Blot's chosen objective for the new campaign
    metaObjective = answers.objective;
    const reverseMap = {
      OUTCOME_SALES: "sales",
      OUTCOME_LEADS: "leads",
      OUTCOME_TRAFFIC: "traffic",
      OUTCOME_AWARENESS: "awareness",
      OUTCOME_ENGAGEMENT: "engagement",
    };
    inferredGoal = reverseMap[metaObjective] || inferUserGoal(goalRaw) || "leads";
  } else {
    // Legacy path — used by tests and any dead IntakeGoalCard reference
    inferredGoal = inferUserGoal(goalRaw) || "leads";
    metaObjective = GOAL_TO_META[inferredGoal] || "OUTCOME_LEADS";
  }

  const budgetAnswer = answers.budget || {};
  let dailyCents, durationDays, budgetPeriod, totalBudgetCents;

  if (budgetAnswer.budgetType === "lifetime" && budgetAnswer.totalBudgetCents) {
    // New lifetime path from redesigned budget step
    totalBudgetCents = budgetAnswer.totalBudgetCents;
    dailyCents = budgetAnswer.dailyCents || Math.round(totalBudgetCents / (budgetAnswer.durationDays || 14));
    durationDays = budgetAnswer.durationDays || 14;
    budgetPeriod = "lifetime";
  } else if (budgetAnswer.dailyCents) {
    dailyCents = budgetAnswer.dailyCents;
    durationDays = budgetAnswer.durationDays || 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  } else if (budgetAnswer.totalCents) {
    const breakdown = computeBudgetBreakdown(budgetAnswer.totalCents);
    dailyCents = breakdown.dailyCents;
    durationDays = breakdown.durationDays;
    totalBudgetCents = budgetAnswer.totalCents;
    budgetPeriod = "daily";
  } else if (budgetAnswer.isCustom) {
    const parsed = parseBudgetInput(budgetAnswer.label || "");
    dailyCents = parsed.dailyCents || parsed.rawCents || 3000;
    durationDays = parsed.durationDays || 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  } else {
    dailyCents = 3000;
    durationDays = 14;
    totalBudgetCents = dailyCents * durationDays;
    budgetPeriod = "daily";
  }

  // product_details now carries only the ad destination URL — pricing has
  // moved to the brand-economics intake step. answers.product_details shape:
  //   { label, products: [{ id, name, url, ... }] }
  const productDetails = answers.product_details;

  // Brand-level economics — answers.brand_economics is the source of truth at
  // campaign time, with brandKit (business_economics) as fallback for the rare
  // case where the intake step was bypassed (legacy answers, programmatic
  // submission). Brand-level AOV reflects actual order revenue (Shopify
  // Meta-attributed cascade) and is bundle/cross-sell-aware — replacing the
  // old per-product unit-price guess.
  const brandEconomics = answers.brand_economics;
  const intakeAovCents = Number.isFinite(brandEconomics?.aov_cents) && brandEconomics.aov_cents > 0
    ? brandEconomics.aov_cents
    : null;
  const intakeMarginPercent = Number.isFinite(brandEconomics?.margin_percent) && brandEconomics.margin_percent > 0
    ? brandEconomics.margin_percent
    : null;
  const brandAovCents = brandKit?.aov_cents || null;
  const brandMarginPercent = brandKit?.profit_margin_percent || null;

  const defaultMargin = DEFAULT_MARGIN_BY_MODEL[model];
  // Nonprofits: margin not applicable. Otherwise: intake → brand kit → model
  // default. Only the model-default falls back to a hardcoded value; the
  // intake step is the gate that ensures real numbers reach this code.
  const marginPercent = defaultMargin === null
    ? null
    : (intakeMarginPercent ?? brandMarginPercent ?? defaultMargin);

  // Per-plan AOV override path (past Meta campaign) takes precedence over
  // intake/brand AOV — it's actual purchase action_value averaged across a
  // comparable campaign and is the highest-confidence per-order revenue
  // signal we have access to.
  const aovCents = options.aovOverride?.cents
    ?? intakeAovCents
    ?? brandAovCents
    ?? null;

  const phasedPlan = computePhasedPlan({
    totalBudgetCents,
    objectiveKey: metaObjective,
    marginPercent,
    priceCents: aovCents,
    industryCategory: brandKit?.industry || null,
  });

  const industryBenchmarks = brandKit?.industry_benchmarks || null;

  // Resolve metrics via the product-level calibration fallback chain (Phase 3):
  // plan-specific calibrated → industry → none.
  // The caller is responsible for combining the current run's rollup with the
  // selected product's stored calibration into a single options.calibratedMetrics.
  // Calibration is rejected if its objective doesn't match the current campaign.
  const metrics = resolveMetrics({
    planCalibrated: options.calibratedMetrics || null,
    industryBenchmarks,
    currentObjective: metaObjective,
    resolvedBenchmarks: options.resolvedBenchmarks || null,
  });

  // Profitability check — central viability gate. Computed here so the LLM
  // can see the projected outcomes in the prefilled JSON when generating
  // creative rationale. proposePlanDocument re-computes this defensively.
  // launchDate threads forward-projecting Q4 seasonality into the verdict.
  const launchDate = options.launchDate || new Date().toISOString();
  const predictions = computeProfitabilityCheck({
    aovCents,
    marginPercent,
    cpmCents: metrics.cpmCents,
    ctrPct: metrics.ctrPct,
    cvrPct: metrics.cvrPct,
    dailyBudgetCents: dailyCents,
    durationDays,
    launchDate,
  });

  // Use the user's chosen objective directly — don't silently downgrade.
  // The viability warning handles budget misalignment with recommendations.
  const blotObjective = META_TO_BLOT[metaObjective] || "LEADS";

  const productImages = answers.products?.imageUrls || [];
  const productGroups = answers.products?.productGroups || [];
  const landingPage = answers.landing_page?.value || answers.landing_page?.label || brandKit?.website_url || "";

  const productFocus = productImages.length > 0
    ? (PRODUCT_FOCUS_BY_MODEL[model] || "Selected products")
    : goalRaw || "General business";

  // Creative status counts
  const imageStatus = answers.products?.imageStatus || {};
  const readyImages = Object.values(imageStatus).filter((s) => s === "ready").length;
  const needsWorkImages = Object.values(imageStatus).filter((s) => s === "needs_work").length;

  const isLifetime = budgetPeriod === "lifetime";

  // Schedule: user-picked dates from the merged schedule+budget step take precedence.
  // Fall back to today + durationDays for lifetime budgets (Meta requires end_time).
  // Daily campaigns with no user dates stay open-ended (runs until paused).
  const userStartDate = answers.budget?.startDate || answers.dates?.startDate || null;
  const userEndDate = answers.budget?.endDate || answers.dates?.endDate || null;
  const derivedStart = isLifetime ? new Date().toISOString().split("T")[0] : null;
  const derivedEnd = isLifetime
    ? new Date(Date.now() + durationDays * 86400000).toISOString().split("T")[0]
    : null;
  const scheduleStart = userStartDate || derivedStart;
  const scheduleEnd = userEndDate || derivedEnd;

  // Phase 4C: Turn product_learnings into decisional inputs — expected CPA,
  // suggested angle, audience priorities. Gracefully no-ops when learnings are
  // absent (first-time campaigns).
  // Prior for the CPA blend is the current campaign's projected CPA — a real
  // probabilistic forecast (not a business constraint). Derived from predictions
  // which use Bayesian-blended CPM/CTR/CVR.
  const projectedCpaCents = predictions?.projectedConversions > 0
    ? Math.round(predictions.totalSpendCents / predictions.projectedConversions)
    : null;
  const learningsApplied = applyProductLearnings(options.pastLearnings || [], {
    projectedCpaCents,
    breakEvenCpaCents: predictions?.breakEvenCpaCents || null, // fallback only
    objective: metaObjective,
  });

  // Phase 4: Build audience config from geo, customer list, and pixel data.
  // This determines ad set structure (cold, lookalike, retargeting).
  // Phase 4C: audiencePriorities reorders the structure when prior winning
  // audience types exist for this product.
  const geo = answers.geo || { country: "US", states: [] };
  const customerList = answers.customer_list?.skipped ? null : (answers.customer_list || null);
  const audienceConfig = buildAudienceConfig({
    customerList,
    geo,
    hasPixel: options.hasPixel || false,
    retargetingPool: options.retargetingPool || null,
    resolvedPixel: options.resolvedPixel || null,
    audiencePriorities: learningsApplied.audiencePriorities,
  });

  // Derive audience_type from audienceConfig
  const hasMultipleAudienceTypes = audienceConfig.lookalike.viable || audienceConfig.retargeting.eligible;
  const audienceType = hasMultipleAudienceTypes ? "mixed" : "cold";

  // ─ Phase 4 v4.0 plan assembly ─────────────────────────────────────────
  // Build the new-shape plan fragment via routeObjective + constraint regime.
  // Falls through gracefully for unsupported objectives (Traffic / Awareness
  // / Engagement) — those just get legacy fields, no v4 fragment.
  const v4Fragment = buildV4PlanFragment({
    objective: metaObjective,
    brandName: brandKit?.business_name || "Campaign",
    productFocus: {
      product_id: productDetails?.products?.[0]?.id || "unknown",
      name: productDetails?.products?.[0]?.name || answers.products?.productName || "Product",
      // price_cents is the AOV used for break-even / target-CPA math. It's
      // brand-level (Shopify Meta-attributed cascade or user override),
      // sourced via the brand-economics intake step — bundle/cross-sell-aware.
      // The 5000 cent fallback only fires when the gate is bypassed, which
      // shouldn't happen in normal user flow.
      price_cents: aovCents || 5000,
      margin_percent: marginPercent || 50,
      image_url: productImages[0] || null,
      landing_page_url: landingPage || null,
    },
    geo,
    budget: {
      period: budgetPeriod,
      daily_budget_cents: budgetPeriod === "daily" ? dailyCents : null,
      lifetime_budget_cents: budgetPeriod === "lifetime" ? totalBudgetCents : null,
    },
    schedule: {
      start_date: scheduleStart,
      end_date: scheduleEnd,
      duration_days: durationDays,
    },
    pixel_id: options.resolvedPixel?.id || null,
    page_id: options.pageId || null,
    customerListAudiences: options.customerListAudiences || null,
    cohort: options.cohortMetrics || null,
    contribution_buffer_pct: 0.30,
    aov_cents_override: options.aovOverride || null,
  });

  // Determine constraint regime from the user's industry + sub-niche.
  // resolveSpecialAdCategories returns an array (empty when standard regime).
  const specialAdCategories = resolveMetaSpecialCategories(
    brandKit?.industry || null,
    answers.sub_niche?.id || null,
  ) || [];
  const constraintRegime = specialAdCategories.length > 0
    ? CONSTRAINT_REGIMES.SPECIAL_AD_CATEGORY
    : CONSTRAINT_REGIMES.STANDARD;

  // Apply constraint regime to the v4 fragment (no-op for STANDARD).
  const constrainedV4 = v4Fragment
    ? applyConstraintRegime({
        plan_fragment: v4Fragment,
        regime: constraintRegime,
        special_ad_categories: specialAdCategories,
      })
    : null;

  // ─ v5 plan_data assembly (SALES + ecom_dtc only per master Section 1) ──
  // v5 fields are additive. v4 fields above stay populated for backward compat.
  // aovProvenance mirrors the same shape that buildSalesPlan stores under
  // economics.aov_provenance — single source of truth for the badge layer.
  // Source label cascade: past_meta_campaign override (highest confidence) →
  // shopify_meta / shopify_all / manual (intake step or brand_economics) →
  // brand_economics (intake without source) → brand_economics_default (no
  // input at all but plan still ran via fallback).
  const intakeSource = brandEconomics?.aov_source || null;
  const aovProvenance = options.aovOverride
    ? {
        source: "past_meta_campaign",
        campaign_id: options.aovOverride.campaign_id,
        campaign_name: options.aovOverride.campaign_name,
        sample: options.aovOverride.sample,
        window_days: options.aovOverride.window_days,
        synced_at: options.aovOverride.synced_at,
      }
    : { source: intakeSource || (intakeAovCents ? "brand_economics" : "brand_economics_default") };
  // V5 path eligibility — gated on the user-declared product_type from intake.
  // physical_product / digital_product run through the v5 funnel-cascade math.
  // service / subscription have no v5 path yet — the intake step blocks these
  // with a coming-soon card before submission, so this check is also a
  // belt-and-suspenders gate for programmatic / non-UI submissions.
  // normalizeProductType filters out legacy free-text values from Shopify
  // imports. Falls back to the industry-derived business model when type is
  // missing (legacy answers, products created before the field existed).
  const pickedProductType = normalizeProductType(answers.product_pick?.product_type);
  const productIsV5 = pickedProductType
    ? V5_ELIGIBLE_PRODUCT_TYPES.has(pickedProductType)
    : model === "product";
  const isV5Eligible = metaObjective === "OUTCOME_SALES" && productIsV5;
  const v5 = isV5Eligible ? buildV5Fields({
    brandKit, answers, model, dailyCents, durationDays, marginPercent, aovCents,
    aovProvenance, metrics, predictions, constraintRegime, options, geo,
  }) : null;

  return {
    campaign_name: `${brandKit?.business_name || "Campaign"} — ${goalRaw || "Growth"}`,
    objective: blotObjective,
    budget_cents: isLifetime ? totalBudgetCents : dailyCents,
    budget_period: budgetPeriod,
    schedule: {
      duration_days: durationDays,
      ...(scheduleStart && { start_date: scheduleStart }),
      ...(scheduleEnd && { end_date: scheduleEnd }),
    },
    audience_type: audienceType,
    audience_description: brandKit?.target_audience || "Broad audience — let Meta find your best customers",
    audience_config: audienceConfig,
    product_focus: productFocus,
    product_groups: productGroups,
    product_name: answers.products?.productName || brandKit?.business_name || "Product",
    user_experience_level: deriveExperienceLevel(
      options.pastCampaigns,
      options.pastLearnings,
    ),
    image_urls: productImages,
    image_status: { ready: readyImages, needs_work: needsWorkImages },
    landing_page: landingPage,
    margin_percent: marginPercent,
    aov_cents: aovCents,
    user_goal_label: goalRaw,
    user_inferred_goal: inferredGoal,
    optimization_event: answers.optimizationEvent || null,
    // sub_niche — set only when the user's industry requires the follow-up
    // (Finance, Legal, Mobile Apps). Read by resolveSpecialAdCategories at
    // campaign push to pick the correct Meta special_ad_categories array.
    // null for all other industries (no compliance impact).
    sub_niche: answers.sub_niche?.id || null,
    budget_pacing: {
      userRequestedBudget: totalBudgetCents,
      phase1DailyCents: phasedPlan?.phase1?.dailyCents || dailyCents,
      phase1DurationDays: phasedPlan?.phase1?.durationDays || 7,
      scenario: phasedPlan?.scenario || "flat",
      seasonalMultiplier: getSeasonalMultiplier(brandKit?.industry),
      cpaSource: "industry_benchmark",
    },
    // Budget pool — tracks the user's originally-stated total budget across
    // this and future scale campaigns. Null when the user didn't commit to a
    // specific total upfront (daily/weekly/monthly rates or no chat context).
    // Downstream scale flows should read reserve_cents here and decrement as
    // they allocate budget from the pool.
    budget_pool: budgetAnswer.budgetPool
      ? {
          stated_total_cents: budgetAnswer.budgetPool.statedTotalCents || null,
          committed_cents: budgetAnswer.budgetPool.committedCents || null,
          reserve_cents: budgetAnswer.budgetPool.reserveCents || null,
        }
      : null,
    predictions,
    metrics_source: metrics.source,
    metrics_past_weight: metrics.pastWeight,
    // Phase 4C: learning-derived fields. All nullable when no past data exists.
    expected_cpa_cents: learningsApplied.expectedCpaCents,
    expected_cpa_confidence: learningsApplied.expectedCpaConfidence,
    suggested_angle: learningsApplied.suggestedAngle,
    suggested_angle_rationale: learningsApplied.suggestedAngleRationale,
    audience_priorities: learningsApplied.audiencePriorities,
    learning_summary: learningsApplied.learningSummary,

    // ─ Phase 4 v4.0 shape (coexists with legacy fields above) ─────────────
    // Populated for supported objectives (Sales / Leads / App). Null for
    // Traffic / Awareness / Engagement until those paths ship — see
    // PHASE-4-DEFERRED-SCOPE.md. Consumers that understand plan_version 4.0
    // should prefer these over the legacy fields.
    plan_version: constrainedV4 ? PLAN_VERSION : null,
    built_at: constrainedV4 ? new Date().toISOString() : null,
    constraint_regime: constrainedV4 ? constraintRegime : null,
    special_ad_categories: specialAdCategories,
    campaign: constrainedV4?.campaign || null,
    // v4 ad_sets overlay the legacy ad_sets key — they carry the new role-based
    // shape plus compat fields for any legacy reader. We include both via the
    // separate key `ad_sets_v4` to keep the legacy `ad_sets` slot unclaimed
    // for any downstream code that expects the old shape. Phase 5 UI should
    // read ad_sets_v4 when plan_version === "4.0".
    ad_sets_v4: constrainedV4?.ad_sets || null,
    economics: constrainedV4?.economics || null,
    cohort: constrainedV4 && options.cohortMetrics
      ? {
          ...options.cohortMetrics,
          ad_set_count_decision: extractAdSetCountDecision(constrainedV4.audit),
        }
      : null,
    product: constrainedV4
      ? {
          product_id: productDetails?.products?.[0]?.id || "unknown",
          name: productDetails?.products?.[0]?.name || answers.products?.productName || "Product",
          price_cents: aovCents || null,
          margin_percent: marginPercent,
          image_url: productImages[0] || null,
          landing_page_url: landingPage || null,
        }
      : null,
    audit: constrainedV4?.audit || null,

    // Persist the cascade-resolved benchmarks so plan-brief consumers
    // (usePlanDashboardData, FunnelChart) can read sharper numbers than
    // the synchronous client-side `lookupIndustryBenchmarks` would give.
    // Layer 1 platform data flows through here when available.
    resolved_benchmarks: options.resolvedBenchmarks
      ? {
          source: options.resolvedBenchmarks.source,
          confidence: options.resolvedBenchmarks.confidence,
          cpmCents: options.resolvedBenchmarks.cpmCents ?? null,
          ctrPct: options.resolvedBenchmarks.ctrPct ?? null,
          cvrPct: options.resolvedBenchmarks.cvrPct ?? null,
          cpaCents: options.resolvedBenchmarks.cpaCents ?? null,
          cpcCents: options.resolvedBenchmarks.cpcCents ?? null,
          cplCents: options.resolvedBenchmarks.cplCents ?? null,
          cppCents: options.resolvedBenchmarks.cppCents ?? null,
          roas: options.resolvedBenchmarks.roas ?? null,
          frequency: options.resolvedBenchmarks.frequency ?? null,
          campaignCount: options.resolvedBenchmarks.campaignCount ?? null,
        }
      : null,

    // Business model resolution audit trail. business_model_override carries
    // the user's explicit acknowledgment from intake when industry vs
    // product_type disagreed. business_model_used is the value Blot actually
    // used downstream (override when set, inferred otherwise) — surfaced so
    // viability and the plan-brief can avoid recomputing from brandKit.
    business_model_override: businessModelOverride,
    business_model_used: model,
    business_model_inferred: inferredModel,

    // ─ v5 fields (additive; populated only when SALES + ecom_dtc per master Section 1) ─
    // When v5 is active, plan_version is upgraded to "5.0" but v4 fields above
    // stay populated for backward compat per master doc Section 3.
    ...(v5 ? {
      plan_version: PLAN_VERSION_V5,
      version: 1,
      business_model: "ecom_dtc",
      funnel_taxonomy_id: FUNNEL_TAXONOMY_V5,
      playbook_versions: v5.playbook_versions,
      source_inputs_snapshot: v5.source_inputs_snapshot,
      hypothesis: v5.hypothesis,
      test_structure: v5.test_structure,
      audience: v5.audience,
      branch_points: v5.branch_points,
      ownership: v5.ownership,
      restraint: v5.restraint,
    } : {}),
  };
}

/**
 * Assemble the v5 contract block. Master doc Section 3.
 * Pure composition over the v5 builders. Only called when v5 is eligible
 * (SALES + ecom_dtc per master Section 1).
 */
function buildV5Fields({ brandKit, answers, model, dailyCents, durationDays, marginPercent, aovCents, aovProvenance = null, metrics, predictions, constraintRegime, options, geo }) {
  // Compute target CPA + ad set count for downstream builders.
  const targetCpaCents = aovCents && marginPercent ? Math.floor(aovCents * (marginPercent / 100) * 0.7) : 0;
  const cohort = options.cohortMetrics || null;
  // launch_date defaults to plan-build time. Forward-projects seasonality
  // across the full run window so Q4-launching plans see honest impressions,
  // verdicts, and learning-floor budgets.
  const launchDate = options.launchDate || new Date().toISOString();
  const adSetDecision = computeAdSetCount({
    cohort,
    dailyBudgetCents: dailyCents,
    targetCpaCents,
    objective: "OUTCOME_SALES",
    launchDate, durationDays,
  });
  const optimizationEvent = answers.optimizationEvent || "PURCHASE";

  const hypothesis = buildHypothesis({
    aovCents, marginPercent,
    cpmCents: metrics.cpmCents, ctrPct: metrics.ctrPct, cvrPct: metrics.cvrPct,
    dailyBudgetCents: dailyCents, durationDays,
    resolvedBenchmarks: options.resolvedBenchmarks,
    industry: brandKit?.industry,
    launchDate,
  });
  const test_structure = buildTestStructure({
    dailyBudgetCents: dailyCents, durationDays,
    targetCpaCents, adSetCount: adSetDecision.count, optimizationEvent,
  });
  // Per master §7: prospecting and retention have different bands when
  // ad_set_count > 1. We pass a role-conditioned band builder so each ad
  // set generates its own expected_funnel_bands. Campaign-level bands stay
  // sourced from buildHypothesis (prospecting-default) for the analyzer's
  // campaign rollup.
  const audience = {
    ad_sets: buildAudienceAdSets({
      adSetCount: adSetDecision.count,
      dailyBudgetCents: dailyCents,
      geo, customerListAudiences: options.customerListAudiences || null,
      optimizationEvent,
      expectedFunnelBands: hypothesis.expected_funnel_bands,
      buildBandsForRole: (role) => buildExpectedFunnelBands({
        resolvedBenchmarks: options.resolvedBenchmarks,
        industry: brandKit?.industry,
        creativeMix: "mixed",
        audienceRole: role,
        aovCents,
        dailyBudgetCents: dailyCents,
        durationDays,
        launchDate,
      }),
      constraintRegime,
    }),
  };
  return {
    playbook_versions: buildPlaybookVersions(),
    source_inputs_snapshot: buildSourceInputsSnapshot({
      industry: brandKit?.industry,
      subNiche: answers.sub_niche?.id || null,
      businessModel: "ecom_dtc",
      aovCents, aovProvenance, marginPercent,
      pixelId: options.resolvedPixel?.id || null,
      geo,
    }),
    hypothesis,
    test_structure,
    audience,
    branch_points: buildBranchPoints(),
    ownership: buildOwnership(),
    restraint: buildRestraint({ dailyBudgetCents: dailyCents, learningFloorCents: learningFloorCents(targetCpaCents) }),
  };
}

/**
 * Call the right Phase 4 builder for the given objective. Returns null for
 * objectives outside V1 scope (those still get the legacy plan shape and
 * the intake-side guardrail in Chunk 8 will prevent us from reaching here
 * for them in production).
 */
function buildV4PlanFragment({
  objective,
  brandName,
  productFocus,
  geo,
  budget,
  schedule,
  pixel_id,
  page_id,
  customerListAudiences,
  cohort,
  contribution_buffer_pct,
  aov_cents_override = null,
}) {
  const input = {
    brand_name: brandName,
    product_focus: productFocus,
    geo,
    budget,
    schedule,
    pixel_id,
    customer_list_audiences: customerListAudiences,
    cohort,
    contribution_buffer_pct,
    // Per-plan AOV override — only consumed by buildSalesPlan; other builders
    // ignore the field. Sales→Sales path only (purchase action_values exist
    // only on Sales campaigns).
    aov_cents_override: objective === "OUTCOME_SALES" ? aov_cents_override : null,
    // Objective-specific extras — builders ignore what doesn't apply.
    page_id,
    conversion_location: page_id ? "INSTANT_FORM" : "WEBSITE",
    has_crm_quality_signal: false,
    optimization_stage: "INSTALL",
    target_cpi_cents: 500, // placeholder for App; callers should override
    app: null,
    platform: "UNIVERSAL",
  };

  try {
    return routeObjective(objective, input);
  } catch (err) {
    if (err instanceof UnsupportedObjectiveError) {
      // Expected for Traffic / Awareness / Engagement — the intake-side
      // guardrail should have blocked these before we got here in production.
      // For dev / tests where the guardrail isn't in the stack, we log &
      // fall through to legacy-only output. Event log fires so we can
      // monitor how often the guardrail fails to catch these upstream.
      console.warn(`[prefillPlanFields] Phase 4 skipped: ${err.message}`);
      // Avoid tight coupling to eventLog here (prefillPlanFields is synchronous
      // and pure-ish); the caller (bulkIntakeController) already sees the
      // plan_version: null signal and can log its own event.
      return null;
    }
    throw err;
  }
}

/**
 * Pull the ad_set_count audit entry out of the constrained v4 fragment's
 * audit trail. Surfaces the "why 1 vs 2 ad sets" decision to plan_data.cohort.
 */
function extractAdSetCountDecision(audit) {
  const entry = audit?.entries?.find((e) => e.key === "ad_set_count");
  if (!entry) return null;
  return {
    count: entry.output?.count ?? null,
    retention_eligible: entry.output?.retention_eligible ?? false,
    reason: entry.reason_code || null,
  };
}
