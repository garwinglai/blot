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
import {
  inferAwarenessFromObjective,
  AWARENESS_LEVELS,
  HOOK_VARIANTS,
  HOOK_PATTERNS_BY_ANGLE,
  HEADLINE_FORMULAS,
} from "@/playbooks/creativePlaybooks";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { formatBudgetDisplay } from "@/lib/utils/budget";

const OBJECTIVE_TO_META = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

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
  const metaObjective = OBJECTIVE_TO_META[merged.objective] || "OUTCOME_LEADS";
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
  merged.architecture_reasoning = structure.reasoning;

  // Creative mix + CTAs
  const creativeMix = getCreativeMixByTier(budgetTier);
  merged.creative_mix = creativeMix;
  const validCTAs = getCTAsForObjective(metaObjective);
  merged.ad_copy = {
    ...merged.ad_copy,
    ctas: validCTAs.slice(0, creativeMix.ctas).map((cta) => META_CTA_DISPLAY[cta] || cta),
  };
  merged.refresh_cadence = tierDef.refreshCadence;

  // Awareness chain
  const awarenessLevel = inferAwarenessFromObjective(metaObjective);
  const awarenessDef = AWARENESS_LEVELS[awarenessLevel] || AWARENESS_LEVELS.solution_aware;
  const hookVariants = HOOK_VARIANTS[awarenessLevel] || HOOK_VARIANTS.solution_aware;
  const selectedAngles = merged.creative_direction?.angles || [];
  const hookPatternsByAngle = {};
  const headlineFormulasByAngle = {};
  for (const angle of selectedAngles) {
    if (HOOK_PATTERNS_BY_ANGLE[angle]) hookPatternsByAngle[angle] = HOOK_PATTERNS_BY_ANGLE[angle];
    if (HEADLINE_FORMULAS[angle]) headlineFormulasByAngle[angle] = HEADLINE_FORMULAS[angle];
  }
  merged.awareness_level = awarenessLevel;
  merged.hook_strategy = {
    focus: awarenessDef.hookFocus,
    variants: hookVariants,
    patterns_by_angle: hookPatternsByAngle,
    headline_formulas_by_angle: headlineFormulasByAngle,
  };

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

  // Goal recommendation — business-model-aware
  merged.goal_recommendation = buildGoalRecommendation({
    userGoal: merged.user_inferred_goal || "leads",
    dailyCents,
    aovCents,
    marginPct: marginPercent,
    industryBenchmarks: brandKit?.industry_benchmarks,
    businessModel: inferBusinessModel(brandKit),
  });

  // Section context
  merged.section_context = {
    ...merged.section_context,
    audience: structure.reasoning
      ? `${structure.reasoning} Audience type: ${merged.audience?.type || "cold"}.${prefilled.audience_config?.geo?.states?.length ? ` Geo: ${prefilled.audience_config.geo.states.join(", ")}` : " Geo: US nationwide"}`
      : merged.section_context?.audience,
    architecture: `${budgetTier.replace("_", " ")} (${merged.budget_display}). ${structure.campaignType || "Standard"} campaign with ${merged.ad_sets.length} ad set(s). ${structure.reasoning}`,
    creative: `Your ${merged.objective} objective targets ${awarenessDef.label} audiences. Hook strategy: ${awarenessDef.hookFocus}. With ${merged.budget_display} budget (${budgetTier.replace("_", " ")}), we recommend ${tierDef.creatives.min}-${tierDef.creatives.max} creatives across: ${selectedAngles.join(", ") || "default"}.`,
    creative_framework: {
      awareness_level: awarenessLevel,
      awareness_label: awarenessDef.label,
      hook_focus: awarenessDef.hookFocus,
      hook_variants: hookVariants,
      hook_patterns: hookPatternsByAngle,
      headline_formulas: headlineFormulasByAngle,
    },
    success: targetRoas
      ? `Break-even ROAS: ${targetRoas}x${targetCpaCents ? `. Break-even CPA: $${(targetCpaCents / 100).toFixed(2)}` : ""} — based on ${aovCents ? `$${(aovCents / 100).toFixed(0)} product price` : "your selected product"} at ${marginPercent}% margin.`
      : "Complete the intake margin question for personalized ROAS/CPA targets.",
    scaling: `Creative refresh: ${tierDef.refreshCadence}. Allocate 10-20% budget for testing new concepts; shift 80-90% to proven winners after learning phase.`,
  };

  return merged;
}
