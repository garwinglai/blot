/**
 * Patch an existing plan_data with new intake answers.
 * Merges intake-sourced fields and recomputes all deterministic fields.
 * Creative fields (hooks, headlines, rationale, etc.) are left untouched.
 */

import { prefillPlanFields } from "./prefillPlanFields";
import { BUDGET_TIERS, getBudgetTier } from "./tiers";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "./mathHelpers";
import { learningPhaseViabilityCheck } from "./learningPhaseViability";
import { computeProfitabilityCheck, extractBenchmarkMetrics } from "./profitabilityCheck";
import { resolveCalibratedMetrics } from "./rollupMetricsFromCampaigns";
import { classifyPlanChange, checkLearningPhaseLock } from "./learningPhaseLock";
import { computeBudgetImpact } from "./computeBudgetImpact";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { getCreativeMixByTier, getCTAsForObjective } from "@/playbooks/campaignStrategyPlaybooks";
import { META_CTA_DISPLAY } from "@/playbooks/creativePlacementPlaybook";
import { formatBudgetDisplay } from "@/lib/utils/budget";
import { BLOT_TO_META } from "./objectiveMapping";
import { computeCreativeCapacity } from "./creativeCapacity";
import { buildDecisionWhys } from "./buildDecisionWhys";
import { buildGamePlan, deriveAudienceStrategy } from "./buildGamePlan";
import { buildLearningPhase } from "./buildLearningPhase";

export function patchPlanFromIntake(existingPlan, newAnswers, brandKit, businessProfile, options = {}) {
  // options.calibratedMetrics — Phase 3 calibration computed by the caller (revisionController)
  // from past campaign rollup. Passed through to prefillPlanFields' fallback chain.
  const prefilled = prefillPlanFields(newAnswers, brandKit, { calibratedMetrics: options.calibratedMetrics });

  // Learning phase guard — block destructive changes during learning
  const learningStatus = options.learningStatus || existingPlan._learningStatus || null;
  if (learningStatus === "LEARNING") {
    const tempMerged = { ...existingPlan, budget_cents: prefilled.budget_cents, objective: prefilled.objective, audience: existingPlan.audience };
    const changes = classifyPlanChange(existingPlan, tempMerged);
    const blocks = changes.map(c => checkLearningPhaseLock({ learningStatus, ...c })).filter(r => r.blocked);
    if (blocks.length > 0) {
      return {
        ...existingPlan,
        _learningLock: {
          blocked: true,
          reasons: blocks.map(b => b.reason),
          canOverride: blocks.every(b => b.canOverride),
        },
      };
    }
  }

  const merged = { ...existingPlan };

  // ── Patch intake-sourced fields ──
  merged.objective = prefilled.objective;
  merged.budget_cents = prefilled.budget_cents;
  merged.budget_period = prefilled.budget_period || "daily";
  merged.schedule = prefilled.schedule || merged.schedule;
  merged.product_focus = prefilled.product_focus;
  merged.images = prefilled.image_urls || [];
  merged.product_groups = prefilled.product_groups || [];
  merged.margin_percent = prefilled.margin_percent;
  merged.user_goal_label = prefilled.user_goal_label;
  merged.user_inferred_goal = prefilled.user_inferred_goal;
  merged.user_experience_level = prefilled.user_experience_level || "new";
  merged.budget_pacing = prefilled.budget_pacing;
  merged.image_status = prefilled.image_status;
  if (merged.audience) {
    merged.audience.type = prefilled.audience_type || "cold";
    // Phase 4: update audience config in plan
    if (prefilled.audience_config) {
      merged.audience.geo = prefilled.audience_config.geo;
      merged.audience.exclude_existing_customers = prefilled.audience_config.excludeExistingCustomers;
      merged.audience.lookalike = prefilled.audience_config.lookalike;
      merged.audience.retargeting = prefilled.audience_config.retargeting;
      merged.audience.customer_list_audience_id = prefilled.audience_config.customerListAudienceId;
    }
  }

  // ── Recompute deterministic fields ──
  const metaObjective = BLOT_TO_META[merged.objective] || "OUTCOME_LEADS";
  const DEFAULT_EVENTS = { OUTCOME_SALES: "PURCHASE", OUTCOME_LEADS: "LEAD", OUTCOME_TRAFFIC: "LANDING_PAGE_VIEW" };
  merged.optimization_event = prefilled.optimization_event || DEFAULT_EVENTS[metaObjective] || "PURCHASE";
  const isLifetime = merged.budget_period === "lifetime";
  const dailyCents = isLifetime
    ? Math.round(merged.budget_cents / (merged.schedule?.duration_days || 14))
    : merged.budget_cents;
  merged.daily_budget_cents = dailyCents;

  // Optimization event detail — for SALES, check if budget supports enough purchases
  const industryCategory = brandKit?.industry || businessProfile?.industry || null;
  if (metaObjective === "OUTCOME_SALES") {
    const budgetImpact = computeBudgetImpact({
      dailyCents,
      objectiveKey: metaObjective,
      priceCents: prefilled.aov_cents,
      marginPercent: merged.margin_percent,
      industryCategory,
    });
    const weeklyPurchases = Math.round(budgetImpact.estimatedWeeklyEvents);
    const computedEvent = weeklyPurchases >= 5 ? "PURCHASE" : "ADD_TO_CART";
    merged.optimization_event = computedEvent;
    merged.optimization_event_detail = {
      chosen: computedEvent,
      reason: computedEvent === "PURCHASE" ? "sufficient_volume" : "insufficient_purchase_volume",
      weekly_purchases: weeklyPurchases,
      weekly_atc: Math.round(weeklyPurchases * 4),
      switched_from_purchase: computedEvent !== "PURCHASE",
    };
  } else {
    merged.optimization_event_detail = null;
  }

  const budgetTier = getBudgetTier(dailyCents);
  const tierDef = BUDGET_TIERS[budgetTier];

  merged.budget_display = isLifetime
    ? `$${Math.round(merged.budget_cents / 100).toLocaleString()} over ${merged.schedule?.duration_days || 14} days`
    : formatBudgetDisplay(dailyCents, merged.budget_period);
  merged.budget_tier = budgetTier;

  // Campaign structure (Phase 4: audience-aware)
  const structure = buildCampaignStructure({
    budgetCents: dailyCents,
    objective: metaObjective,
    businessProfile: businessProfile || {},
    audienceConfig: prefilled.audience_config || null,
  });
  merged.ad_sets = structure.ad_sets.map((as) => ({
    name: as.name,
    audience_type: as.audience_type || "cold",
    budget_split_pct: as.budget_split_pct ?? (structure.ad_sets.length === 1 ? 100 : Math.round(100 / structure.ad_sets.length)),
    budget_cents: as.budget_cents,
    targeting: as.targeting || {},
    targeting_notes: as.audience_type === "retargeting"
      ? "Website visitors (last 30 days)"
      : as.audience_type === "lookalike"
        ? "People similar to your customers"
        : "Let Meta optimize (Advantage+)",
    exclude_existing_customers: as.exclude_existing_customers || false,
    optimization_event: merged.optimization_event,
  }));
  // CTAs (deterministic from objective)
  const creativeMix = getCreativeMixByTier(budgetTier);
  const validCTAs = getCTAsForObjective(metaObjective);
  merged.ad_copy = {
    ctas: validCTAs.slice(0, creativeMix.ctas).map((cta) => META_CTA_DISPLAY[cta] || cta),
  };
  merged.refresh_cadence = tierDef.refreshCadence;

  // Success metrics — AOV comes from prefilled (selected product price), never Shopify aggregates
  const aovCents = prefilled.aov_cents;
  merged.aov_cents = aovCents;
  const marginPercent = merged.margin_percent;
  let targetRoas = null;
  let targetCpaCents = null;
  if (marginPercent && marginPercent > 0) {
    targetRoas = Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10;
  }
  if (aovCents && aovCents > 0 && marginPercent && marginPercent > 0) {
    targetCpaCents = calculateBreakEvenCPA(aovCents, marginPercent);
  }
  merged.success_metrics = {
    ...merged.success_metrics,
    target_roas: targetRoas,
    target_cpa_cents: targetCpaCents,
  };

  // Profitability check — re-computed to keep predictions in sync after intake edits.
  // Uses the shared resolveCalibratedMetrics helper (Bayesian blending of past
  // calibration with industry benchmarks). Same logic as bulkIntakeController.
  const resolvedMetrics = resolveCalibratedMetrics({
    planCalibrated: options.calibratedMetrics,
    industryMetrics: extractBenchmarkMetrics(brandKit?.industry_benchmarks),
    currentObjective: metaObjective,
  });
  merged.predictions = computeProfitabilityCheck({
    aovCents,
    marginPercent,
    cpmCents: resolvedMetrics.cpmCents,
    ctrPct: resolvedMetrics.ctrPct,
    cvrPct: resolvedMetrics.cvrPct,
    dailyBudgetCents: dailyCents,
    durationDays: merged.schedule?.duration_days || 14,
  });
  merged.metrics_source = resolvedMetrics.source;
  merged.metrics_past_weight = resolvedMetrics.pastWeight;

  // Viability (kept as secondary signal — Phase 2 demotes it in the UI)
  merged.viability = learningPhaseViabilityCheck({
    dailyBudgetCents: dailyCents,
    targetCpaCents,
    adSetCount: merged.ad_sets.length,
    metaObjective,
    industryCategory: brandKit?.industry || businessProfile?.industry || null,
    brandKit,
  });

  // Creative capacity
  merged.creative_capacity = computeCreativeCapacity({
    dailyBudgetCents: dailyCents,
    targetCpaCents,
    adSetCount: merged.ad_sets.length,
    optimizationEvent: merged.optimization_event,
    durationDays: merged.schedule?.duration_days || 14,
  });

  // Decision rationale (structured)
  merged.decision_whys = buildDecisionWhys({
    objective: merged.objective,
    optimizationEventDetail: merged.optimization_event_detail,
    viability: merged.viability,
    structure,
    audienceConfig: prefilled.audience_config || null,
    dailyBudgetCents: dailyCents,
    targetCpaCents,
    creativeCapacity: merged.creative_capacity,
    refreshCadence: tierDef.refreshCadence,
    predictions: merged.predictions,
  });

  // Learning phase projections
  merged.learning_phase = buildLearningPhase({
    dailyBudgetCents: dailyCents,
    targetCpaCents,
    adSetCount: merged.ad_sets.length,
    optimizationEvent: merged.optimization_event,
    durationDays: merged.schedule?.duration_days || 14,
    predictions: merged.predictions,
  });

  // Game plan with checkpoint schedule
  const audienceStrategy = deriveAudienceStrategy(merged.ad_sets);
  merged.game_plan = buildGamePlan({
    durationDays: merged.schedule?.duration_days || 14,
    userExperienceLevel: merged.user_experience_level || "new",
    audienceStrategy,
    optimizationEvent: merged.optimization_event,
    hasPixel: businessProfile?.hasPixel || false,
  });

  // Clean up removed fields from prior phases (in case they exist on old plans)
  delete merged.goal_recommendation;
  delete merged.section_context;
  delete merged.architecture_reasoning;
  delete merged.creative_direction;
  delete merged.hook_strategy;
  delete merged.awareness_level;
  delete merged.creative_mix;
  delete merged.hypothesis;
  delete merged.rationale;
  delete merged.trust_builders;
  delete merged.performance_snapshots;
  delete merged.action_log;
  delete merged.creative_versions;

  return merged;
}
