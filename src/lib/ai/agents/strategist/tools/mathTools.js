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
import { computeTestSize } from "@/lib/ads/business/computeTestSize";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { resolveBenchmarks, deriveGeoRegion } from "@/lib/ads/business/resolveBenchmarks";
import { rollupMetricsFromCampaigns, buildCalibratedMetricsPayload } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { getSeasonalMultiplier } from "@/playbooks/seasonalityMultipliers";
import { getCampaigns } from "@/services/meta";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";
import { effectiveAov, effectiveMargin } from "../resolvers";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message, hint = null) => JSON.stringify({ ok: false, error: message, hint });

export function createMathTools(ctx) {
  return {
    compute_break_even: tool({
      description: "Compute break-even CPA and ROAS. By default reads AOV + margin " +
        "from working_draft + brand_kit (strategist flow) — but you MAY pass " +
        "aov_cents + margin_pct explicitly when you already have them from " +
        "consult_product_catalog (the conversational flow has no working_draft " +
        "snapshot, so pass them there). Explicit values win; omit them to read " +
        "from context.",
      inputSchema: z.object({
        aov_cents: z.number().int().positive().optional()
          .describe("Average order value in CENTS. Pass when you have it (e.g. from consult_product_catalog); omit to read from working_draft."),
        margin_pct: z.number().min(0).max(100).optional()
          .describe("Gross margin percent 0-100. Pass alongside aov_cents; omit to read from context."),
      }),
      execute: async ({ aov_cents, margin_pct } = {}) => {
        // Explicit args win (conversational flow passes them); fall back to the
        // working_draft/brand_kit resolvers (strategist flow) when omitted.
        const ctxAov = effectiveAov(ctx.workingDraft, ctx.contextSnapshot);
        const ctxMargin = effectiveMargin(ctx.workingDraft, ctx.contextSnapshot);
        const aovValue = aov_cents != null ? aov_cents : ctxAov.value;
        const marginValue = margin_pct != null ? margin_pct : ctxMargin.value;
        const aovSource = aov_cents != null ? "explicit_arg" : ctxAov.source;
        const marginSource = margin_pct != null ? "explicit_arg" : ctxMargin.source;
        if (aovValue == null || marginValue == null) {
          return err("AOV or margin not yet known — pass aov_cents + margin_pct, or set them on the product first.", "missing_economics");
        }
        const cpa = Math.round(calculateBreakEvenCPA(aovValue, marginValue));
        const roas = calculateBreakEvenROAS(marginValue);
        return ok({
          break_even_cpa_cents: cpa, break_even_roas: roas,
          inputs: { aov_cents: aovValue, margin_pct: marginValue, aov_source: aovSource, margin_source: marginSource },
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

    recommend_test_size: tool({
      description: "Grounded facts for deciding HOW MANY ADS and ANGLES to test — derived from " +
        "THIS user's budget and projected cost per result, not generic per-ad dollar rules. " +
        "Returns how many conversions the flight will produce and the MOST ads each of which " +
        "can still accumulate enough conversions to read as a winner (max_ads_for_signal). " +
        "YOU decide the final ad and angle counts from these: scale the count to what the budget " +
        "can read — more budget supports more variations; narrow to fewer only when signal per ad " +
        "would be too thin (a consolidated ad set lets Meta optimize across the ads, so extra " +
        "variations aren't wasted). Each angle needs ~2 ads to compare within it; angles can never " +
        "exceed ads. Pass the projected cost per result from consult_budget_assessment (projected_cpa_cents).",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        projected_cpa_cents: z.number().int().positive()
          .describe("Projected cost per result (consult_budget_assessment's projected_cpa_cents — the funnel midpoint). Drives how many conversions the flight produces."),
        duration_days: z.number().int().positive()
          .describe("The flight length in days you decided for THIS plan (same value you'll pass to the plan). Drives how many total conversions the flight produces, which caps how many ads can each read as a winner. No default — pass the duration you chose."),
        ad_set_count: z.number().int().positive().default(1)
          .describe("How many ad sets the budget splits across. Usually 1 for a cold-start prospecting plan."),
      }),
      execute: async ({ daily_budget_cents, projected_cpa_cents, duration_days, ad_set_count = 1 }) => {
        return ok(computeTestSize({
          dailyBudgetCents: daily_budget_cents,
          projectedCpaCents: projected_cpa_cents,
          durationDays: duration_days,
          adSetCount: ad_set_count,
        }));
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
        "verdict on whether the campaign makes a profit at that budget.",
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
      description:
        "Project how many conversions a budget yields per week — FACTS to inform " +
        "(not dictate) the Meta optimization event. Returns projected weekly purchases " +
        "vs Meta's ~50/week learning threshold; YOU choose the event using the " +
        "conversion-event posture (default Purchase even on a modest budget or cold " +
        "pixel; step to Initiate Checkout only when truly starved). The PLAN makes the " +
        "binding call factoring the pixel's real purchase history — so don't promise the " +
        "user a different event than the plan will choose.",
      inputSchema: z.object({
        daily_budget_cents: z.number().int().positive(),
        target_cpa_cents: z.number().int().positive(),
      }),
      execute: async ({ daily_budget_cents, target_cpa_cents }) => {
        const projectedWeeklyPurchases = Math.round((daily_budget_cents * 7) / target_cpa_cents);
        return ok({
          projected_weekly_purchases: projectedWeeklyPurchases,
          learning_phase_weekly_threshold: 50,
          clears_learning_on_purchase: projectedWeeklyPurchases >= 50,
          note:
            "Purchase optimizes well even below 50/week by leaning on the pixel's history " +
            "+ Meta's broad signal, so staying on Purchase is the default. Add-to-Cart fires " +
            "roughly 4x more often (rough DTC average) so it clears learning at a lower budget, " +
            "but optimizes toward cart-adders, not buyers. Initiate Checkout sits between, " +
            "closest to real purchase intent. The plan factors the pixel's actual purchase " +
            "history when it finalizes the event.",
        });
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
          // This chat's account. `.maybeSingle()` errored on a second account and
          // reported "no Meta" to an owner with years of history.
          const { data: rows } = await rowsForUser(ctx.supabase, ctx.userId, "access_token, ad_account_id, metadata");
          const integration = accountRowFor(rows, ctx.adAccountId);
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
      description: "Compute target CPA. By default reads AOV + margin from " +
        "working_draft + brand_kit (strategist flow) — but you MAY pass " +
        "aov_cents + margin_pct explicitly when you have them from " +
        "consult_product_catalog (the conversational flow has no working_draft " +
        "snapshot). Explicit values win; omit to read from context. Optional " +
        "buffer override (default 30% leaves room for contribution profit).",
      inputSchema: z.object({
        contribution_buffer_pct: z.number().min(0).max(0.9).default(0.30).optional(),
        aov_cents: z.number().int().positive().optional()
          .describe("Average order value in CENTS. Pass when you have it; omit to read from working_draft."),
        margin_pct: z.number().min(0).max(100).optional()
          .describe("Gross margin percent 0-100. Pass alongside aov_cents; omit to read from context."),
      }),
      execute: async ({ contribution_buffer_pct = 0.30, aov_cents, margin_pct } = {}) => {
        const ctxAov = effectiveAov(ctx.workingDraft, ctx.contextSnapshot);
        const ctxMargin = effectiveMargin(ctx.workingDraft, ctx.contextSnapshot);
        const aovValue = aov_cents != null ? aov_cents : ctxAov.value;
        const marginValue = margin_pct != null ? margin_pct : ctxMargin.value;
        const aovSource = aov_cents != null ? "explicit_arg" : ctxAov.source;
        const marginSource = margin_pct != null ? "explicit_arg" : ctxMargin.source;
        if (aovValue == null || marginValue == null) {
          return err("AOV or margin not yet known — pass aov_cents + margin_pct, or set them on the product first.", "missing_economics");
        }
        const cpa = computeTargetCpa(aovValue, marginValue, contribution_buffer_pct);
        return ok({
          target_cpa_cents: cpa,
          inputs: { aov_cents: aovValue, margin_pct: marginValue, contribution_buffer_pct, aov_source: aovSource, margin_source: marginSource },
        });
      },
    }),

    project_outcome_at_budget: tool({
      description: "Budget slider: given a daily budget + duration, return projected " +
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
