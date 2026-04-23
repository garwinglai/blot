/**
 * propose_plan_document tool — Plan Agent creates a structured campaign plan.
 * AI provides core fields → tool computes all deterministic fields → validates → saves.
 *
 * Deterministic fields (never AI-guessed):
 * - ad_sets from buildCampaignStructure()
 * - success metrics from calculateBreakEvenROAS/CPA
 * - profitability predictions from computeProfitabilityCheck()
 * - creative_capacity, decision_whys, game_plan, learning_phase (Phase 3)
 *
 * Creative fields (hooks, headlines, copy, awareness) are NOT stored in plan_data.
 * They're generated independently by the creative pipeline after plan approval.
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { markIntakeComplete } from "@/lib/ads/business/intakeState";
import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { computeProfitabilityCheck, extractBenchmarkMetrics } from "@/lib/ads/business/profitabilityCheck";
import { resolveCalibratedMetrics } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

import { toDailyCents, formatBudgetDisplay } from "@/lib/utils/budget";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { BLOT_TO_META } from "@/lib/ads/business/objectiveMapping";
import { computeCreativeCapacity } from "@/lib/ads/business/creativeCapacity";
import { buildDecisionWhys } from "@/lib/ads/business/buildDecisionWhys";
import { buildGamePlan, deriveAudienceStrategy } from "@/lib/ads/business/buildGamePlan";
import { buildLearningPhase } from "@/lib/ads/business/buildLearningPhase";

export function createProposePlanDocumentTool(context) {
  const { supabase, userId, conversationId, businessProfile, brandKit, calibratedMetrics, audienceConfig, userSignals, resolvedBenchmarks, pastLearnings, learningSummary, prefilled } = context;

  return tool({
    description:
      "Create a structured campaign plan document for the FIRST time in a conversation. Call when you have: objective, budget, and audience. " +
      "The tool automatically computes ad sets, CTAs, success targets, creative capacity, learning phase projections, and checkpoint schedule. " +
      "You provide core campaign fields; the tool computes all strategy and structure. " +
      "DO NOT call this tool for changes to an existing plan — use propose_plan_edit instead. " +
      "This tool will error if a draft plan already exists in the conversation.",
    inputSchema: z.object({
      campaign_name: z.string().describe("Descriptive campaign name"),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]),
      budget_cents: z.number().int().positive().describe("Budget in cents (e.g. 5000 = $50)"),
      // "lifetime" means budget_cents is the total across the campaign duration
      // (vs "daily" which means per-day spend). "total" kept as alias for
      // backwards compatibility with existing plan_data in the DB.
      budget_period: z.enum(["daily", "weekly", "monthly", "total", "lifetime"]).default("daily"),
      schedule: z.object({
        start_date: z.string().optional(),
        end_date: z.string().optional(),
        duration_days: z.number().int().min(1).optional(),
      }).optional(),
      // Audience (AI-provided)
      audience_type: z.enum(["cold", "warm", "lookalike", "retargeting", "mixed"]).default("cold"),
      audience_description: z.string().describe("Target audience description"),
      // Strategy (AI-provided)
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
      // Phase 4C: learning-derived fields. AI must pass these through verbatim
      // from the prefilled values. They are nullish — absent for first-time campaigns.
      expected_cpa_cents: z.number().int().min(0).nullish().describe("Historical-blend expected CPA from prefilled.expected_cpa_cents"),
      expected_cpa_confidence: z.enum(["high", "med", "low"]).nullish().describe("Confidence label from prefilled.expected_cpa_confidence"),
      suggested_angle: z.string().nullish().describe("Prior winning angle for this product from prefilled.suggested_angle"),
      suggested_angle_rationale: z.string().nullish().describe("Plain-language justification from prefilled.suggested_angle_rationale"),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      const metaObjective = BLOT_TO_META[args.objective] || "OUTCOME_LEADS";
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

      // ── DETERMINISTIC: Campaign structure (Phase 4: Advantage+ single campaign) ──
      // Phase 4 produces ONE campaign with 1-2 ad sets (prospecting ± retention).
      // Legacy plan_data shape expects a `campaigns` array + `ad_sets` flat view,
      // so we wrap the single Phase 4 campaign into the legacy outer shape here.
      const structure = buildCampaignStructure({
        budgetCents: dailyBudgetCents,
        objective: metaObjective,
        businessProfile: businessProfile || {},
        audienceConfig: audienceConfig || null,
      });
      const campaigns = [{
        name: args.campaign_name,
        campaign_type: structure.campaignType,
        budget_cents: dailyBudgetCents,
        ad_sets: structure.ad_sets,
      }];
      const adSets = structure.ad_sets.map((as) => ({
        name: as.name,
        audience_type: as.audience_type || "cold",
        budget_split_pct: as.budget_split_pct ?? (structure.ad_sets.length === 1 ? 100 : Math.round(100 / structure.ad_sets.length)),
        budget_cents: as.budget_cents,
        targeting: as.targeting || {},
        targeting_notes: as.audience_type === "retention"
          ? "Past customers (direct target)"
          : "Let Meta optimize (Advantage+ Audience)",
        exclude_existing_customers: as.exclude_existing_customers || false,
        optimization_event: as.optimization_event,
      }));
      const structureDecision = {
        type: "advantage_plus_single",
        reasoning: structure.reasoning,
        ad_set_count: structure.ad_sets.length,
      };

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
      // helper for Bayesian blending of past calibration with benchmark priors.
      // Phase 4: benchmark prior comes from 3-layer hierarchy (platform > industry > cross-industry)
      // resolved once in bulkIntakeController and passed via context.
      const benchmarkMetrics = resolvedBenchmarks
        ? { cpmCents: resolvedBenchmarks.cpmCents, ctrPct: resolvedBenchmarks.ctrPct, cvrPct: resolvedBenchmarks.cvrPct }
        : extractBenchmarkMetrics(brandKit?.industry_benchmarks);
      const resolvedMetrics = resolveCalibratedMetrics({
        planCalibrated: calibratedMetrics,
        industryMetrics: benchmarkMetrics,
        currentObjective: metaObjective,
      });
      const metricsSource = resolvedMetrics.source;
      const benchmarkSource = resolvedBenchmarks?.source || "industry_external";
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

      // ── DETERMINISTIC: Creative capacity ──
      // Use projected CPA (what Meta will likely charge) rather than break-even
      // CPA (max tolerable). Break-even CPA for high-AOV products can be $100+,
      // making the min-spend-per-creative unrealistically large and capping
      // creatives at 2. Projected CPA from profitability check uses industry
      // benchmarks and reflects actual expected cost.
      const durationDays = args.schedule?.duration_days || 14;
      const projectedCpaCents = predictions?.projectedConversions > 0
        ? Math.round(predictions.totalSpendCents / predictions.projectedConversions)
        : targetCpaCents;
      const creativeCapacity = computeCreativeCapacity({
        dailyBudgetCents,
        targetCpaCents: projectedCpaCents || targetCpaCents,
        adSetCount: adSets.length,
        optimizationEvent,
        durationDays,
      });

      // ── DETERMINISTIC: Structured decision_whys ──
      const decisionWhys = buildDecisionWhys({
        objective: args.objective,
        optimizationEventDetail,
        viability,
        structure: { ad_sets: adSets },
        audienceConfig,
        dailyBudgetCents,
        targetCpaCents,
        creativeCapacity,
        refreshCadence: tierDef.refreshCadence,
        predictions,
      });

      // ── DETERMINISTIC: Learning phase projections ──
      const learningPhase = buildLearningPhase({
        dailyBudgetCents,
        targetCpaCents,
        adSetCount: adSets.length,
        optimizationEvent,
        durationDays,
        predictions,
      });

      // ── DETERMINISTIC: Game plan with checkpoint schedule ──
      const audienceStrategy = deriveAudienceStrategy(adSets);
      const gamePlan = buildGamePlan({
        durationDays,
        userExperienceLevel: args.user_experience_level || "new",
        audienceStrategy,
        optimizationEvent,
        hasPixel: businessProfile?.hasPixel || false,
        targetCpaCents,
        expectedCpaCents: args.expected_cpa_cents || null,
        objective: metaObjective,
      });

      // ── Warnings ──
      const warnings = [
        ...(guardrailResult.warnings || []),
        ...(budgetAdequacy?.message ? [budgetAdequacy.message] : []),
        ...(viability.warning ? [viability.warning] : []),
      ];

      const budgetDisplay = formatBudgetDisplay(dailyBudgetCents, args.budget_period);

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
        user_experience_level: args.user_experience_level,
        schedule: args.schedule || {},
        // Audience
        audience: {
          type: args.audience_type,
          description: args.audience_description,
          geo: audienceConfig?.geo || { country: "US", states: [] },
          exclude_existing_customers: audienceConfig?.excludeExistingCustomers || false,
          lookalike: audienceConfig?.lookalike || null,
          retargeting: audienceConfig?.retargeting || null,
          customer_list_audience_id: audienceConfig?.customerListAudienceId || null,
        },
        // Architecture (COMPUTED — Phase 4B multi-campaign)
        campaigns: campaigns,
        structure_decision: structureDecision,
        budget_type: "CBO", // Phase 4: always campaign-level budget
        ad_sets: adSets, // flattened backward compat view
        budget_tier: budgetTier,
        // Optimization event (COMPUTED)
        optimization_event: optimizationEvent,
        optimization_event_detail: optimizationEventDetail,
        // Success (COMPUTED)
        success_metrics: {
          target_roas: targetRoas,
          target_cpa_cents: targetCpaCents,
          kpis: args.kpis,
        },
        decision_framework: args.decision_framework,
        // Creative capacity (COMPUTED)
        creative_capacity: creativeCapacity,
        // Decision rationale (COMPUTED — structured enums + numbers)
        decision_whys: decisionWhys,
        // Game plan with checkpoint schedule (COMPUTED)
        game_plan: gamePlan,
        // Learning phase projections (COMPUTED — concrete numbers)
        learning_phase: learningPhase,
        // User signals extracted from conversation history (rule-based)
        user_signals: userSignals || null,
        // Scaling (COMPUTED)
        refresh_cadence: tierDef.refreshCadence,
        scaling_notes: args.scaling_notes,
        // Images
        images: args.image_urls || [],
        product_groups: args.product_groups || [],
        // Margin + AOV (persisted for updates/regeneration)
        margin_percent: marginPercent,
        aov_cents: aovCents,
        // Profitability check — central viability prediction
        predictions,
        metrics_source: metricsSource,
        metrics_past_weight: resolvedMetrics.pastWeight,
        // Resolved metrics stored for PATCH route recomputation
        resolved_metrics: {
          cpmCents: resolvedMetrics.cpmCents,
          ctrPct: resolvedMetrics.ctrPct,
          cvrPct: resolvedMetrics.cvrPct,
        },
        // Benchmark hierarchy source (Phase 4)
        benchmark_source: benchmarkSource,
        benchmark_confidence: resolvedBenchmarks?.confidence || "moderate",
        // Learning phase viability
        viability,
        // Past product learnings summary (for context in future reads)
        prior_learnings: pastLearnings ? {
          campaign_count: pastLearnings.length,
          latest_cpa_cents: pastLearnings[0]?.actual_metrics?.cpa_cents || null,
          latest_roas: pastLearnings[0]?.actual_metrics?.roas || null,
          cpa_trend_pct: pastLearnings[0]?.cpa_change_pct || null,
          roas_trend_pct: pastLearnings[0]?.roas_change_pct || null,
          winning_angles: [...new Set(pastLearnings.flatMap((l) => l.winning_angles || []))],
          losing_angles: [...new Set(pastLearnings.flatMap((l) => l.losing_angles || []))],
        } : null,
        // Phase 4C decisional fields — separate from prior_learnings summary.
        // target_cpa_cents above stays as break-even (the viability ceiling);
        // expected_cpa_cents is the historical-blend projection.
        expected_cpa_cents: args.expected_cpa_cents || null,
        expected_cpa_confidence: args.expected_cpa_confidence || null,
        suggested_angle: args.suggested_angle || null,
        suggested_angle_rationale: args.suggested_angle_rationale || null,
        audience_priorities: audienceConfig?.audiencePriorities || [],
        learning_summary: learningSummary || null,

        // ── Phase 4 v4.0 fragment (from prefillPlanFields) ──
        // These fields are the source of truth for Phase 5 UI + Phase 8 push.
        // Populated for supported objectives (Sales / Leads / App Promotion).
        // Null for Traffic / Awareness / Engagement — see PHASE-4-DEFERRED-SCOPE.md.
        plan_version: prefilled?.plan_version || null,
        built_at: prefilled?.built_at || null,
        constraint_regime: prefilled?.constraint_regime || null,
        special_ad_categories: prefilled?.special_ad_categories || [],
        campaign: prefilled?.campaign || null,
        ad_sets_v4: prefilled?.ad_sets_v4 || null,
        economics: prefilled?.economics || null,
        cohort: prefilled?.cohort || null,
        product: prefilled?.product || null,
        audit: prefilled?.audit || null,
      };

      // ── Persist (creation only — error if a draft already exists) ──
      let planId;
      let campaignEntityId;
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
        // Create campaign entities — one per campaign in multi-campaign plans
        const campaignEntityIds = [];
        for (const campaignEntry of campaigns) {
          const campaignLabel = campaigns.length > 1
            ? `${args.campaign_name} — ${campaignEntry.purpose}`
            : args.campaign_name;
          const { data: campaign, error: campaignErr } = await supabase
            .from("campaigns")
            .insert({
              user_id: userId,
              name: campaignLabel,
              status: "planning",
              source: "blot",
              campaign_role: campaignEntry.campaign_role,
            })
            .select("id")
            .single();
          if (campaignErr) return JSON.stringify({ error: `Failed to create campaign: ${campaignErr.message}` });
          campaignEntry.campaign_entity_id = campaign.id;
          campaignEntityIds.push({ id: campaign.id, role: campaignEntry.campaign_role });
        }
        campaignEntityId = campaignEntityIds[0].id; // primary for backward compat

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
            campaign_entity_id: campaignEntityId,
            campaign_entity_ids: campaignEntityIds,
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

      return JSON.stringify({ plan_id: planId, campaign_entity_id: campaignEntityId, campaign_name: args.campaign_name, plan_data: planData, budget_display: budgetDisplay, warnings });
    },
  });
}
