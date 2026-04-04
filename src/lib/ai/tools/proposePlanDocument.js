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
import { maxProductsForBudget } from "@/playbooks/productBudgetPlaybook";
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
import { inferBusinessModel } from "@/playbooks/businessModelMap";

import { formatBudgetDisplay } from "@/lib/utils/budget";

const OBJECTIVE_TO_META = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export function createProposePlanDocumentTool(context) {
  const { supabase, userId, conversationId, businessProfile, brandKit } = context;

  return tool({
    description:
      "Create a structured campaign plan document. Call when you have at minimum: objective, budget, audience, and creative angles. " +
      "The tool automatically computes ad sets, CTAs, creative mix, success targets, and awareness-driven hook/headline patterns. " +
      "You provide strategic/creative fields; the tool computes structural/deterministic fields.",
    inputSchema: z.object({
      campaign_name: z.string().describe("Descriptive campaign name"),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]),
      budget_cents: z.number().int().positive().describe("Budget in cents (e.g. 5000 = $50)"),
      budget_period: z.enum(["daily", "weekly", "monthly", "total"]).default("daily"),
      schedule: z.object({
        start_date: z.string().optional(),
        end_date: z.string().optional(),
        duration_days: z.number().int().min(1).optional(),
      }).optional(),
      // Audience (AI-provided)
      audience_type: z.enum(["cold", "warm", "lookalike", "mixed"]).default("cold"),
      audience_description: z.string().describe("Target audience description"),
      audience_interests: z.array(z.string()).optional().default([]),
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
      // Margin (from intake per-product margins)
      margin_percent: z.number().min(0).max(100).optional().describe("Profit margin % from intake (per-product average)"),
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
      const dailyBudgetCents = args.budget_cents;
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

      // ── DETERMINISTIC: Campaign structure ──
      const structure = buildCampaignStructure({
        budgetCents: dailyBudgetCents,
        objective: metaObjective,
        businessProfile: businessProfile || {},
      });
      const adSets = structure.ad_sets.map((as, i) => ({
        name: as.name,
        budget_split_pct: structure.ad_sets.length === 1 ? 100 : Math.round(100 / structure.ad_sets.length),
        budget_cents: as.budget_cents,
        targeting_notes: "Let Meta optimize (Advantage+)",
      }));

      // ── DETERMINISTIC: CTAs ──
      const validCTAs = getCTAsForObjective(metaObjective);
      const aiCTAs = (args.hooks?.length > 0 ? [] : []).concat(validCTAs.slice(0, 3));

      // ── DETERMINISTIC: Creative mix ──
      const creativeMix = getCreativeMixByTier(budgetTier);
      const maxProducts = maxProductsForBudget(dailyBudgetCents, budgetTier);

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
      const aovCents = brandKit?.aov_cents || businessProfile?.AOV || null;
      const marginPercent = args.margin_percent || null;
      let targetRoas = null;
      let targetCpaCents = null;

      if (marginPercent && marginPercent > 0) {
        targetRoas = Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10;
      }
      if (aovCents && aovCents > 0 && marginPercent && marginPercent > 0) {
        targetCpaCents = calculateBreakEvenCPA(aovCents, marginPercent);
      }

      // ── DETERMINISTIC: Learning phase viability ──
      const viability = learningPhaseViabilityCheck({
        dailyBudgetCents,
        targetCpaCents,
        adSetCount: adSets.length,
        metaObjective,
        industryCategory: brandKit?.industry_category || businessProfile?.industry || null,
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
          ? `${structure.reasoning} Audience type: ${args.audience_type}.`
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
          ? `Break-even ROAS: ${targetRoas}x${targetCpaCents ? `. Break-even CPA: $${(targetCpaCents / 100).toFixed(2)}` : ""} — based on ${aovCents ? `$${(aovCents / 100).toFixed(0)} AOV` : "brand kit"} at ${marginPercent}% margin.`
          : "Complete the intake margin question for personalized ROAS/CPA targets.",
        scaling: `Creative refresh: ${tierDef.refreshCadence}. Allocate 10-20% budget for testing new concepts; shift 80-90% to proven winners after learning phase.`,
      };

      // ── Assemble plan_data ──
      const planData = {
        // Core
        campaign_name: args.campaign_name,
        business_name: brandKit?.business_name || businessProfile?.name || "",
        objective: args.objective,
        budget_cents: dailyBudgetCents,
        budget_period: args.budget_period,
        budget_display: budgetDisplay,
        product_focus: args.product_focus,
        user_goal_label: args.user_goal_label || "",
        goal_recommendation: goalRecommendation,
        user_experience_level: args.user_experience_level,
        hypothesis: args.hypothesis,
        rationale: args.rationale,
        schedule: args.schedule || {},
        // Audience
        audience: {
          type: args.audience_type,
          description: args.audience_description,
          interests: args.audience_interests,
        },
        // Architecture (COMPUTED)
        ad_sets: adSets,
        architecture_reasoning: structure.reasoning,
        budget_tier: budgetTier,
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
        max_products: maxProducts,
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
        // Margin (persisted for updates/regeneration)
        margin_percent: marginPercent,
        // Learning phase viability (computed, informational)
        viability,
        // Lifecycle scaffolding (populated in future phases)
        performance_snapshots: [],
        action_log: [],
        creative_versions: [],
      };

      // ── Persist (replace any existing draft for this conversation) ──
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
          // Update existing draft instead of creating a duplicate
          const { error: updateErr } = await supabase
            .from("campaign_plans")
            .update({ plan_data: planData, viability, version: 1, current_phase: "learning", updated_at: new Date().toISOString() })
            .eq("id", existing.id);
          if (updateErr) return JSON.stringify({ error: `Failed to update plan: ${updateErr.message}` });
          planId = existing.id;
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
