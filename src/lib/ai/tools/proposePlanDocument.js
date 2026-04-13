/**
 * propose_plan_document tool — Plan Agent creates a structured campaign plan.
 * AI provides strategic fields → tool computes deterministic fields → validates → saves.
 *
 * Deterministic fields use existing playbook functions (never AI-guessed):
 * - ad_sets from buildCampaignStructure()
 * - CTAs from getCTAsForObjective()
 * - creative mix from getCreativeMixByTier()
 * - success metrics from calculateBreakEvenROAS/CPA
 * - awareness chain from inferAwarenessFromObjective()
 * - hook patterns from HOOK_PATTERNS_BY_ANGLE
 * - headline formulas from HEADLINE_FORMULAS
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { markIntakeComplete } from "@/lib/ads/business/intakeState";
import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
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
import { getLearningPhaseTemplate, getDecisionWhyTemplates } from "@/playbooks/educationPlaybook";
import { buildGoalRecommendation } from "@/playbooks/objectivePlacementPlaybook";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { computeProfitabilityCheck, extractBenchmarkMetrics } from "@/lib/ads/business/profitabilityCheck";
import { resolveCalibratedMetrics } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

import { toDailyCents, formatBudgetDisplay } from "@/lib/utils/budget";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";

const OBJECTIVE_TO_META = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export function createProposePlanDocumentTool(context) {
  const { supabase, userId, conversationId, businessProfile, brandKit, calibratedMetrics, audienceConfig } = context;

  return tool({
    description:
      "Create a structured campaign plan document for the FIRST time in a conversation. Call when you have at minimum: objective, budget, audience, and creative angles. " +
      "The tool automatically computes ad sets, CTAs, creative mix, success targets, and awareness-driven hook/headline patterns. " +
      "You provide strategic/creative fields; the tool computes structural/deterministic fields. " +
      "DO NOT call this tool for changes to an existing plan — use propose_plan_edit instead. " +
      "This tool will error if a draft plan already exists in the conversation.",
    inputSchema: z.object({
      campaign_name: z.string().describe("Descriptive campaign name"),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]),
      budget_cents: z.number().int().positive().describe("Budget in cents (e.g. 5000 = $50)"),
      // "lifetime" and "total" are aliases — both mean "budget_cents is the total
      // across the campaign duration" (vs "daily" which means per-day spend).
      // The new BudgetImpactSimulator outputs "lifetime"; legacy paths use "total".
      // TODO consolidate to one term codebase-wide.
      budget_period: z.enum(["daily", "weekly", "monthly", "total", "lifetime"]).default("daily"),
      schedule: z.object({
        start_date: z.string().optional(),
        end_date: z.string().optional(),
        duration_days: z.number().int().min(1).optional(),
      }).optional(),
      // Audience (AI-provided)
      audience_type: z.enum(["cold", "warm", "lookalike", "retargeting", "mixed"]).default("cold"),
      audience_description: z.string().describe("Target audience description"),
      // Creative (AI copy)
      creative_angles: z.array(z.string()).optional().default([]).describe("Angle keys: benefit, promo, social_proof, curiosity, lifestyle, comparison, authority, stat_driven"),
      creative_tone: z.string().optional(),
      key_messages: z.array(z.string()).optional().default([]),
      hooks: z.array(z.string()).optional().default([]).describe("Ad copy hooks — follow HOOK_PATTERNS_BY_ANGLE patterns"),
      headlines: z.array(z.string()).optional().default([]).describe("Ad headlines — follow HEADLINE_FORMULAS patterns"),
      primary_text: z.array(z.string()).optional().default([]).describe("Ad primary text"),
      // Strategy (AI-provided)
      hypothesis: z.string().optional().default("").describe("Testable thesis statement"),
      rationale: z.string().optional().default("").describe("Why this approach, citing data/principles"),
      decision_framework: z.array(z.object({
        signal: z.string(),
        threshold: z.string(),
        action: z.string(),
      })).optional().default([]),
      // New fields
      user_goal_label: z.string().optional().default("").describe("The goal label the user chose in intake (e.g. 'Drive online sales')"),
      user_inferred_goal: z.string().optional().default("").describe("Inferred goal key: sales, leads, traffic, awareness, engagement"),
      product_focus: z.string().optional().default("").describe("What the campaign promotes"),
      user_experience_level: z.enum(["new", "intermediate", "experienced"]).optional().default("new"),
      image_urls: z.array(z.string()).optional().default([]).describe("Product image URLs from conversation"),
      product_groups: z.array(z.object({
        name: z.string(),
        images: z.array(z.object({
          id: z.string(),
          url: z.string(),
          name: z.string().optional(),
        })),
      })).optional().default([]).describe("Product groupings from intake"),
      // KPIs (AI-provided, targets are computed)
      kpis: z.array(z.string()).optional().default([]),
      scaling_notes: z.string().optional().default("").describe("Optional scaling/refresh notes"),
      // Margin (from intake per-product margins) — nullish: can be number, null, or omitted
      margin_percent: z.number().min(0).max(100).nullish().describe("Profit margin % from intake (per-product average)"),
      // AOV in cents — pass through from prefilled.aov_cents (selected product price).
      // Nullish because the user may not have picked a product yet (no Shopify fallback).
      aov_cents: z.number().int().min(0).nullish().describe("Average order value in cents — from prefilled.aov_cents"),
      // Trust & transparency (AI-generated per business)
      trust_builders: z.object({
        post_launch_commitment: z.string(),
        projected_outcome_range: z.string(),
        business_specific_insight: z.string(),
        continuation_plan: z.string(),
      }).optional(),
      learning_phase: z.object({
        explanation: z.string(),
        duration_days: z.number().int().default(7),
        what_to_expect: z.string(),
        why_no_changes: z.string(),
      }).optional(),
      decision_whys: z.object({
        objective: z.string().optional(),
        targeting: z.string().optional(),
        budget_split: z.string().optional(),
        creative_mix: z.string().optional(),
        refresh_cadence: z.string().optional(),
      }).optional(),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      const metaObjective = OBJECTIVE_TO_META[args.objective] || "OUTCOME_LEADS";
      const dailyBudgetCents = toDailyCents(args.budget_cents, args.budget_period, args.schedule?.duration_days || 14);
      const budgetTier = getBudgetTier(dailyBudgetCents);
      const tierDef = BUDGET_TIERS[budgetTier];

      // ── Guardrails ──
      const guardrailDraft = {
        objective: metaObjective,
        budget_total_cents: dailyBudgetCents,
        ad_sets: [{ name: "Broad", budget_cents: dailyBudgetCents, targeting: {}, optimization_event: metaObjective }],
      };
      const guardrailResult = runGuardrails(guardrailDraft, { budgetTier });
      if (!guardrailResult.pass) {
        return JSON.stringify({ error: guardrailResult.error, suggestion: guardrailResult.suggestion });
      }

      // ── Budget adequacy — business-model-aware ──
      const budgetAdequacy = getBudgetAdequacySuggestion({
        budgetCents: dailyBudgetCents,
        budgetPeriod: args.budget_period,
        objective: metaObjective,
        businessModel: inferBusinessModel(brandKit),
      });

      // ── DETERMINISTIC: Campaign structure (Phase 4: audience-aware) ──
      const structure = buildCampaignStructure({
        budgetCents: dailyBudgetCents,
        objective: metaObjective,
        businessProfile: businessProfile || {},
        audienceConfig: audienceConfig || null,
      });
      const adSets = structure.ad_sets.map((as) => ({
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
        optimization_event: as.optimization_event,
      }));

      // ── DETERMINISTIC: CTAs ──
      const validCTAs = getCTAsForObjective(metaObjective);
      const aiCTAs = (args.hooks?.length > 0 ? [] : []).concat(validCTAs.slice(0, 3));

      // ── DETERMINISTIC: Creative mix ──
      const creativeMix = getCreativeMixByTier(budgetTier);

      // ── DETERMINISTIC: Awareness chain ──
      const awarenessLevel = inferAwarenessFromObjective(metaObjective);
      const awarenessDef = AWARENESS_LEVELS[awarenessLevel] || AWARENESS_LEVELS.solution_aware;
      const hookVariants = HOOK_VARIANTS[awarenessLevel] || HOOK_VARIANTS.solution_aware;

      // Build hook patterns and headline formulas per selected angle
      const selectedAngles = args.creative_angles || [];
      const hookPatternsByAngle = {};
      const headlineFormulasByAngle = {};
      for (const angle of selectedAngles) {
        if (HOOK_PATTERNS_BY_ANGLE[angle]) hookPatternsByAngle[angle] = HOOK_PATTERNS_BY_ANGLE[angle];
        if (HEADLINE_FORMULAS[angle]) headlineFormulasByAngle[angle] = HEADLINE_FORMULAS[angle];
      }

      // ── DETERMINISTIC: Success metrics ──
      // AOV comes from the user's selected product price (passed via args.aov_cents from
      // prefillPlanFields). Shopify all-channel AOV is never used — it's biased upward
      // by email/repeat/direct buyers and would make break-even math dishonest.
      const aovCents = args.aov_cents || null;
      const marginPercent = args.margin_percent || null;
      let targetRoas = null;
      let targetCpaCents = null;

      if (marginPercent && marginPercent > 0) {
        targetRoas = Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10;
      }
      if (aovCents && aovCents > 0 && marginPercent && marginPercent > 0) {
        targetCpaCents = calculateBreakEvenCPA(aovCents, marginPercent);
      }

      // ── DETERMINISTIC: Optimization event ──
      // For SALES objective, check if budget supports enough purchase events
      // for Meta to exit learning. If not, switch to ADD_TO_CART.
      const industryCategory = brandKit?.industry || businessProfile?.industry || null;
      let optimizationEvent = "PURCHASE";
      let optimizationEventDetail = null;
      if (metaObjective === "OUTCOME_SALES") {
        const budgetImpact = computeBudgetImpact({
          dailyCents: dailyBudgetCents,
          objectiveKey: metaObjective,
          priceCents: aovCents,
          marginPercent,
          industryCategory,
        });
        const weeklyPurchases = Math.round(budgetImpact.estimatedWeeklyEvents);
        optimizationEvent = weeklyPurchases >= 5 ? "PURCHASE" : "ADD_TO_CART";
        const weeklyAtc = Math.round(weeklyPurchases * 4);
        optimizationEventDetail = {
          chosen: optimizationEvent,
          reason: optimizationEvent === "PURCHASE" ? "sufficient_volume" : "insufficient_purchase_volume",
          weekly_purchases: weeklyPurchases,
          weekly_atc: weeklyAtc,
          switched_from_purchase: optimizationEvent !== "PURCHASE",
        };
      }

      // ── DETERMINISTIC: Profitability check ──
      // The central viability gate. Uses the shared resolveCalibratedMetrics
      // helper for Bayesian blending of past calibration with industry benchmarks.
      // Same logic as prefillPlanFields, so the persisted predictions match what
      // the user saw in the budget step UI.
      const resolvedMetrics = resolveCalibratedMetrics({
        planCalibrated: calibratedMetrics,
        industryMetrics: extractBenchmarkMetrics(brandKit?.industry_benchmarks),
        currentObjective: metaObjective,
      });
      const metricsSource = resolvedMetrics.source;
      const predictions = computeProfitabilityCheck({
        aovCents,
        marginPercent,
        cpmCents: resolvedMetrics.cpmCents,
        ctrPct: resolvedMetrics.ctrPct,
        cvrPct: resolvedMetrics.cvrPct,
        dailyBudgetCents,
        durationDays: args.schedule?.duration_days || 14,
      });

      // ── DETERMINISTIC: Learning phase viability ──
      const viability = learningPhaseViabilityCheck({
        dailyBudgetCents,
        targetCpaCents,
        adSetCount: adSets.length,
        metaObjective,
        industryCategory: brandKit?.industry || businessProfile?.industry || null,
        brandKit,
      });

      // ── DETERMINISTIC: Goal recommendation — business-model-aware ──
      const userInferredGoal = args.user_inferred_goal || "leads";
      const goalRecommendation = buildGoalRecommendation({
        userGoal: userInferredGoal,
        dailyCents: dailyBudgetCents,
        aovCents,
        marginPct: marginPercent,
        industryBenchmarks: brandKit?.industry_benchmarks,
        businessModel: inferBusinessModel(brandKit),
      });

      // ── Validation: Hook/headline counts ──
      const warnings = [
        ...(guardrailResult.warnings || []),
        ...(budgetAdequacy?.message ? [budgetAdequacy.message] : []),
        ...(viability.warning ? [viability.warning] : []),
      ];

      if (args.hooks.length > creativeMix.hooks) {
        warnings.push(`${args.hooks.length} hooks provided but ${budgetTier} recommends max ${creativeMix.hooks}. Consider trimming.`);
      }
      if (args.headlines.length > creativeMix.headlines) {
        warnings.push(`${args.headlines.length} headlines provided but ${budgetTier} recommends max ${creativeMix.headlines}. Consider trimming.`);
      }

      // ── Build section_context ──
      const budgetDisplay = formatBudgetDisplay(dailyBudgetCents, args.budget_period);

      const sectionContext = {
        strategy: args.rationale || null,
        audience: structure.reasoning
          ? `${structure.reasoning} Audience type: ${args.audience_type}.${audienceConfig?.geo?.states?.length ? ` Geo: ${audienceConfig.geo.states.join(", ")}` : " Geo: US nationwide"}`
          : null,
        architecture: `${budgetTier.replace("_", " ")} (${budgetDisplay}). ${structure.campaignType} campaign with ${adSets.length} ad set(s). ${structure.reasoning}`,
        creative: `Your ${args.objective} objective targets ${awarenessDef.label} audiences. Hook strategy: ${awarenessDef.hookFocus}. With ${budgetDisplay} budget (${budgetTier.replace("_", " ")}), we recommend ${tierDef.creatives.min}-${tierDef.creatives.max} creatives across your chosen angles: ${selectedAngles.join(", ") || "default"}.`,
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

      // ── Assemble plan_data ──
      const planData = {
        // Core
        campaign_name: args.campaign_name,
        business_name: brandKit?.business_name || businessProfile?.name || "",
        objective: args.objective,
        budget_cents: args.budget_cents,
        daily_budget_cents: dailyBudgetCents,
        budget_period: args.budget_period,
        budget_display: budgetDisplay,
        product_focus: args.product_focus,
        user_goal_label: args.user_goal_label || "",
        goal_recommendation: goalRecommendation,
        user_experience_level: args.user_experience_level,
        hypothesis: args.hypothesis,
        rationale: args.rationale,
        schedule: args.schedule || {},
        // Audience (Phase 4: includes geo + audience structure)
        audience: {
          type: args.audience_type,
          description: args.audience_description,
          geo: audienceConfig?.geo || { country: "US", states: [] },
          exclude_existing_customers: audienceConfig?.excludeExistingCustomers || false,
          lookalike: audienceConfig?.lookalike || null,
          retargeting: audienceConfig?.retargeting || null,
          customer_list_audience_id: audienceConfig?.customerListAudienceId || null,
        },
        // Architecture (COMPUTED)
        ad_sets: adSets,
        architecture_reasoning: structure.reasoning,
        budget_tier: budgetTier,
        // Optimization event (COMPUTED — determines what Meta optimizes for)
        optimization_event: optimizationEvent,
        optimization_event_detail: optimizationEventDetail,
        // Creative
        creative_direction: {
          angles: args.creative_angles,
          tone: args.creative_tone || "",
          key_messages: args.key_messages,
        },
        creative_mix: creativeMix,
        awareness_level: awarenessLevel,
        hook_strategy: {
          focus: awarenessDef.hookFocus,
          variants: hookVariants,
          patterns_by_angle: hookPatternsByAngle,
          headline_formulas_by_angle: headlineFormulasByAngle,
        },
        ad_copy: {
          hooks: args.hooks,
          headlines: args.headlines,
          primary_text: args.primary_text,
          ctas: validCTAs.slice(0, creativeMix.ctas).map((cta) => META_CTA_DISPLAY[cta] || cta),
        },
        // Success (COMPUTED)
        success_metrics: {
          target_roas: targetRoas,
          target_cpa_cents: targetCpaCents,
          kpis: args.kpis,
        },
        decision_framework: args.decision_framework,
        // Scaling (COMPUTED)
        refresh_cadence: tierDef.refreshCadence,
        scaling_notes: args.scaling_notes,
        // Context for UI
        section_context: sectionContext,
        // Images
        images: args.image_urls || [],
        product_groups: args.product_groups || [],
        // Trust & transparency (AI-provided, with deterministic fallbacks)
        trust_builders: args.trust_builders || null,
        learning_phase: args.learning_phase || getLearningPhaseTemplate({
          dailyBudgetCents, objective: args.objective, durationDays: args.schedule?.duration_days || 14,
        }),
        decision_whys: args.decision_whys || getDecisionWhyTemplates({
          objective: args.objective, audienceType: args.audience_type, budgetTier,
          creativeMixCount: creativeMix.hooks + creativeMix.headlines,
          refreshCadence: tierDef.refreshCadence,
        }),
        // Margin + AOV (persisted for updates/regeneration)
        margin_percent: marginPercent,
        aov_cents: aovCents,
        // Profitability check — central viability prediction. Captures the verdict
        // and the funnel projections at industry-prior performance. Phase 2 wires
        // this into the budget step UI as the headline metric.
        predictions,
        // Source label for the metrics used in `predictions` — lets the UI/audit
        // distinguish "based on your past campaigns" vs "industry averages".
        metrics_source: metricsSource,
        // Bayesian past-weight (0–1). Effective contribution of past data to the
        // blended metrics, after directional dampening. UI can show "75% your data,
        // 25% industry" so users see exactly how much their history influenced the math.
        metrics_past_weight: resolvedMetrics.pastWeight,
        // Learning phase viability (computed, informational — kept for now;
        // demoted to secondary signal in Phase 2 when the budget step UI updates)
        viability,
        // Lifecycle scaffolding (populated in future phases)
        performance_snapshots: [],
        action_log: [],
        creative_versions: [],
      };

      // ── Persist (creation only — error if a draft already exists) ──
      let planId;
      if (conversationId) {
        const { data: existing } = await supabase
          .from("campaign_plans")
          .select("id")
          .eq("conversation_id", conversationId)
          .eq("user_id", userId)
          .eq("status", "draft")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existing) {
          // A draft plan already exists. Force the AI to use propose_plan_edit instead
          // so the user gets a HITL approval card for any change.
          return JSON.stringify({
            error:
              "A draft plan already exists in this conversation. Use propose_plan_edit to modify it — the user must approve any change via the HITL card.",
            existing_plan_id: existing.id,
          });
        }
      }

      if (!planId) {
        const { data: row, error } = await supabase
          .from("campaign_plans")
          .insert({
            user_id: userId,
            conversation_id: conversationId || null,
            status: "draft",
            plan_data: planData,
            version: 1,
            current_phase: "learning",
            viability,
          })
          .select("id")
          .single();
        if (error) return JSON.stringify({ error: `Failed to save plan: ${error.message}` });
        planId = row.id;
      }

      // Mark intake as complete in conversation metadata
      if (conversationId) {
        const { data: conv } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("id", conversationId)
          .single();
        if (conv) {
          const meta = conv.metadata || {};
          const updatedIntake = markIntakeComplete(meta.intake_state || {}, { objective: metaObjective, budgetTier, dailyBudgetCents });
          await supabase
            .from("conversations")
            .update({ metadata: { ...meta, intake_state: updatedIntake } })
            .eq("id", conversationId);
        }
      }

      return JSON.stringify({ plan_id: planId, plan_data: planData, budget_display: budgetDisplay, warnings });
    },
  });
}
