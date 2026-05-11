/**
 * Math tools — wrap existing deterministic helpers as AI-callable tools.
 *
 * The strategist agent never writes numbers directly. Any number that ends
 * up in a plan must come from one of these tool calls or from a typed input
 * the user provided. The system prompt enforces this; Zod validates at the
 * emit boundary.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  calculateBreakEvenCPA,
  calculateBreakEvenROAS,
  calculateMinBudgetForLearning,
} from "@/lib/ads/business/mathHelpers";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { computeProfitabilityCheck } from "@/lib/ads/business/profitabilityCheck";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { computeOptimizationEvent } from "@/lib/ads/business/computeOptimizationEventCascade";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { resolveBenchmarks, deriveGeoRegion } from "@/lib/ads/business/resolveBenchmarks";
import { rollupMetricsFromCampaigns, buildCalibratedMetricsPayload } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";
import { getCampaigns } from "@/services/meta";
import { selectArchetype } from "@/playbooks/archetypes/selector";
import { effectiveAov, effectiveMargin } from "../resolvers";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message, hint = null) => JSON.stringify({ ok: false, error: message, hint });

export function createMathTools(ctx) {
  return {
    compute_break_even: tool({
      description: "Compute break-even CPA and ROAS for the CURRENT plan. Reads " +
        "AOV + margin directly from working_draft + brand_kit — you do NOT pass " +
        "values. The tool single-sources from the same resolvers as the budget " +
        "recommendation block to guarantee math consistency.",
      inputSchema: z.object({}),
      execute: async () => {
        const aov = effectiveAov(ctx.workingDraft, ctx.contextSnapshot);
        const margin = effectiveMargin(ctx.workingDraft, ctx.contextSnapshot);
        if (aov.value == null || margin.value == null) {
          return err("AOV or margin not yet known — surface product_pricing card first.", "missing_economics");
        }
        const cpa = Math.round(calculateBreakEvenCPA(aov.value, margin.value));
        const roas = calculateBreakEvenROAS(margin.value);
        return ok({
          break_even_cpa_cents: cpa, break_even_roas: roas,
          inputs: { aov_cents: aov.value, margin_pct: margin.value, aov_source: aov.source, margin_source: margin.source },
        });
      },
    }),

    compute_min_daily_budget: tool({
      description: "Minimum daily budget required to exit Meta's learning phase " +
        "(50 conversion events in 7 days). Returns the floor — anything below " +
        "is Learning Limited and Meta will under-deliver.",
      inputSchema: z.object({
        target_cpa_cents: z.number().int().positive(),
      }),
      execute: async ({ target_cpa_cents }) => {
        const min = calculateMinBudgetForLearning(target_cpa_cents);
        return ok({ min_daily_budget_cents: min });
      },
    }),

    check_learning_viability: tool({
      description: "Will this budget hit Meta's 50-events-per-week threshold for " +
        "the chosen objective? Returns a verdict (ok / learning_limited) plus " +
        "an alternative-objective recommendation when the current one won't work.",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        objective: z.string(),
        target_cpa_cents: z.number().int().positive().optional(),
        industry: z.string().optional(),
      }),
      execute: async (args) => {
        const out = learningPhaseViabilityCheck({
          dailyBudgetCents: args.daily_budget_cents,
          objective: args.objective,
          targetCpaCents: args.target_cpa_cents,
          industry: args.industry,
        });
        return ok(out);
      },
    }),

    project_profitability: tool({
      description: "Full profitability projection for a campaign: budget × duration " +
        "→ projected impressions × CTR × CVR → conversions × AOV → revenue minus " +
        "ad cost minus COGS. Returns projected CPA, ROAS, gross profit, and a " +
        "verdict on whether the math closes.",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        duration_days: z.number().int().positive(),
        cpm_cents: z.number().positive(),
        ctr_pct: z.number().positive(),
        cvr_pct: z.number().positive(),
        aov_cents: z.number().int().positive(),
        margin_pct: z.number().min(0).max(100),
      }),
      execute: async (args) => {
        const result = computeProfitabilityCheck({
          dailyBudgetCents: args.daily_budget_cents,
          durationDays: args.duration_days,
          cpmCents: args.cpm_cents,
          ctrPct: args.ctr_pct,
          cvrPct: args.cvr_pct,
          aovCents: args.aov_cents,
          marginPct: args.margin_pct,
        });
        return ok(result);
      },
    }),

    pick_optimization_event: tool({
      description: "Choose the right Meta optimization event given projected daily " +
        "budget and target CPA. Cascades PURCHASE → ADD_TO_CART → VIEW_CONTENT based " +
        "on whether each event will hit Meta's learning threshold (50 events / 7 days).",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        target_cpa_cents: z.number().int().positive(),
      }),
      execute: async ({ daily_budget_cents, target_cpa_cents }) => {
        const out = computeOptimizationEvent(daily_budget_cents, target_cpa_cents);
        return ok({ optimization_event: out });
      },
    }),

    get_industry_benchmarks: tool({
      description: "Industry-level CPM / CTR / CVR / CPA benchmarks for the user's " +
        "industry × objective × AOV bracket. Use as priors when past campaign data " +
        "is thin or absent. Always cite confidence in your reasoning.",
      inputSchema: z.object({
        industry: z.string().optional(),
        objective: z.string().default("SALES"),
        aov_cents: z.number().int().positive().optional(),
        daily_budget_cents: z.number().int().positive().optional(),
        country: z.string().default("US"),
      }),
      execute: async (args) => {
        try {
          const out = await resolveBenchmarks({
            supabase: ctx.supabase,
            adPlatform: "meta",
            industry: args.industry || ctx.brandKit?.industry || null,
            aovCents: args.aov_cents || null,
            dailyBudgetCents: args.daily_budget_cents || null,
            objective: args.objective,
            geoRegion: deriveGeoRegion({ country: args.country, states: [] }),
          });
          return ok({ benchmarks: out });
        } catch (e) { return err(e.message); }
      },
    }),

    calibrate_metrics: tool({
      description: "Bayesian blend of the user's past Meta campaign metrics (CPM, " +
        "CTR) with industry priors. Returns null when the user has no past " +
        "campaigns. Includes sample_size + confidence so you can weight your " +
        "recommendation honestly.",
      inputSchema: z.object({
        objective: z.string().default("SALES"),
      }),
      execute: async ({ objective }) => {
        try {
          const { data: integration } = await ctx.supabase
            .from("user_integrations")
            .select("access_token, ad_account_id")
            .eq("user_id", ctx.userId)
            .eq("platform", "meta")
            .eq("is_active", true)
            .not("ad_account_id", "is", null)
            .maybeSingle();
          if (!integration?.access_token) return ok({ calibrated: null, reason: "no_meta_integration" });
          const all = await getCampaigns(integration.access_token, integration.ad_account_id, {
            datePreset: "maximum",
          });
          const past = (all || []).filter((c) => (c?.insights?.spend || 0) > 0);
          if (past.length === 0) return ok({ calibrated: null, reason: "no_past_campaigns" });
          const rollup = rollupMetricsFromCampaigns({ campaigns: past, currentObjective: objective });
          const payload = buildCalibratedMetricsPayload(rollup, "past_campaigns");
          return ok({
            calibrated: payload ? { ...payload, meta_cvr_pct: null } : null,
            sample_size: rollup.matchedObjectiveCount || 0,
            campaigns_total: rollup.campaignCount || 0,
            confidence: rollup.matchedObjectiveCount >= 3 ? "high" : (rollup.matchedObjectiveCount >= 1 ? "med" : "low"),
          });
        } catch (e) { return err(e.message); }
      },
    }),

    get_seasonality_multiplier: tool({
      description: "CPM seasonality multiplier for the current month + industry. Q4 " +
        "typically +30-40%, Q1 -15-20%. Apply to CPA targets to keep projections " +
        "honest. Pass an explicit ISO date when projecting forward.",
      inputSchema: z.object({
        industry: z.string().optional(),
        iso_date: z.string().optional()
          .describe("ISO date string (e.g. 2026-12-15). Defaults to today."),
      }),
      execute: async ({ industry, iso_date }) => {
        const date = iso_date ? new Date(iso_date) : new Date();
        const industryLabel = industry || ctx.brandKit?.industry || null;
        const m = getSeasonalMultiplier(industryLabel, date);
        return ok({ multiplier: m, industry: industryLabel, date: date.toISOString() });
      },
    }),

    compute_target_cpa: tool({
      description: "Compute target CPA for the CURRENT plan. Reads AOV + margin " +
        "from working_draft + brand_kit — you do NOT pass values. Optional " +
        "buffer override for advanced cases (default 30% leaves room for " +
        "contribution profit). Single-sourced from the same resolvers as the " +
        "budget recommendation block to guarantee math consistency.",
      inputSchema: z.object({
        contribution_buffer_pct: z.number().min(0).max(0.9).default(0.30).optional(),
      }),
      execute: async ({ contribution_buffer_pct = 0.30 }) => {
        const aov = effectiveAov(ctx.workingDraft, ctx.contextSnapshot);
        const margin = effectiveMargin(ctx.workingDraft, ctx.contextSnapshot);
        if (aov.value == null || margin.value == null) {
          return err("AOV or margin not yet known — surface product_pricing card first.", "missing_economics");
        }
        const cpa = computeTargetCpa(aov.value, margin.value, contribution_buffer_pct);
        return ok({
          target_cpa_cents: cpa,
          inputs: { aov_cents: aov.value, margin_pct: margin.value, contribution_buffer_pct, aov_source: aov.source, margin_source: margin.source },
        });
      },
    }),

    select_archetype: tool({
      description: "Run the deterministic archetype selector. Returns the chosen " +
        "archetype name (BROAD_ACQUISITION / BROAD_PLUS_RETENTION / COLD_LAUNCH), " +
        "the reasoning behind the pick, and which other archetypes were considered. " +
        "Call this AFTER you have target_cpa_cents and budget figured out — the " +
        "selector needs both to evaluate the cohort gate.",
      inputSchema: z.object({
        cohort_size: z.number().int().nullable(),
        cohort_repeat_rate: z.number().min(0).max(1).nullable(),
        cohort_match_count: z.number().int().nullable(),
        daily_budget_cents: z.number().int().positive(),
        target_cpa_cents: z.number().int().positive(),
        duration_days: z.number().int().positive().nullable(),
        launch_date: z.string().nullable(),
        has_meta_pixel: z.boolean(),
        pixel_purchase_events_28d: z.number().int().nullable(),
      }),
      execute: async (args) => {
        const out = selectArchetype(args);
        return ok({
          archetype_name: out.archetype_name,
          reasoning: out.reasoning,
          reason_code: out.reason_code,
          considered: out.considered,
        });
      },
    }),

    project_outcome_at_budget: tool({
      description: "Slider math: given a daily budget + duration, return projected " +
        "weekly events, days to exit learning, and profitability verdict. Use when " +
        "exploring budget options with the user.",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        duration_days: z.number().int().positive(),
        target_cpa_cents: z.number().int().positive(),
        cpm_cents: z.number().positive(),
        ctr_pct: z.number().positive(),
        cvr_pct: z.number().positive(),
        aov_cents: z.number().int().positive(),
        margin_pct: z.number().min(0).max(100),
      }),
      execute: async (args) => {
        const out = computeBudgetImpact({
          dailyBudgetCents: args.daily_budget_cents,
          durationDays: args.duration_days,
          targetCpaCents: args.target_cpa_cents,
          cpmCents: args.cpm_cents,
          ctrPct: args.ctr_pct,
          cvrPct: args.cvr_pct,
          aovCents: args.aov_cents,
          marginPct: args.margin_pct,
        });
        return ok(out);
      },
    }),
  };
}
