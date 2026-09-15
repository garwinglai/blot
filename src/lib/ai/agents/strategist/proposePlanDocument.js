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
import { llmPlanToPlanData } from "@/lib/ads/plan/llmPlanToPlanData";
import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import { calculateBreakEvenROAS, calculateBreakEvenCPA, projectCpaFromFunnel, projectPlanEconomics, recommendedLearningDailyCents } from "@/lib/ads/business/mathHelpers";
import { valuePerResult } from "@/lib/ads/business/valuePerResult";
import { resolveBreakEvenPerResult } from "@/lib/ads/business/resolveBreakEvenPerResult";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { getAdSetsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { resolveSpecialAdCategories } from "@/lib/ads/business/specialAdCategories";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { computeProfitabilityCheck, computeProfitabilityFromCpa, extractBenchmarkMetrics } from "@/lib/ads/business/profitabilityCheck";
import { resolveCalibratedMetrics } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

import { toDailyCents, formatBudgetDisplay } from "@/lib/utils/budget";
import { retryDbWrite } from "@/lib/utils/retryDbWrite";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { computeOptimizationEvent } from "@/lib/ads/business/computeOptimizationEventCascade";
import { BLOT_TO_META, isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";
import { computeCreativeCapacity } from "@/lib/ads/business/creativeCapacity";
import { clampDecidedAdCount, physicalAdCeiling } from "@/lib/ads/business/computeAdsPerAdSet";
import { deriveClampNotes } from "@/lib/ads/plan/deriveClampNotes";
import { resolveBusinessHomepage } from "@/lib/ads/plan/planAccessors";
import { checkPlanDestination, planUsesWebsiteDestination } from "@/lib/ads/plan/checkPlanDestination";
import { meterForLLM } from "@/lib/billing/credits";
import { computeTestSize } from "@/lib/ads/business/computeTestSize";
import { buildDecisionWhys } from "@/lib/ads/business/buildDecisionWhys";
import { buildGamePlan, deriveAudienceStrategy } from "@/lib/ads/business/buildGamePlan";
import { buildLearningPhase } from "@/lib/ads/business/buildLearningPhase";
import { fallbackGeo } from "@/lib/ads/business/marketProfile";
import { defaultOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";

export function createProposePlanDocumentTool(context) {
  const { supabase, userId, conversationId, businessProfile, brandKit, calibratedMetrics, audienceConfig, userSignals, resolvedBenchmarks, pastLearnings, learningSummary, prefilled, workingDraft, contextSnapshot, onDestinationCheckStart } = context;

  // v5 plans (SALES + ecom_dtc) reduce LLM input to two cosmetic strings.
  // All numerical fields (CPA, bands, budgets) are computed by Blot — the LLM
  // is rejected at the Zod boundary if it tries to pass them.
  const isV5 = prefilled?.plan_version === "5.0";

  return tool({
    description: isV5
      ? "Create a v5 campaign plan. Blot has already computed budget, audience, target CPA, expected funnel bands, and every other numerical field — they are NOT your concern. Provide only optional restraint_reasons (plain-language reasons for things the plan is intentionally NOT doing). Do NOT pass campaign_name, budget_cents, objective, or any other field — extras will be ignored."
      : "Create a structured campaign plan document for the FIRST time in a conversation. Call when you have: objective, budget, and audience. The tool automatically computes ad sets, CTAs, success targets, creative capacity, learning phase projections, and checkpoint schedule. You provide core campaign fields; the tool computes all strategy and structure. DO NOT call this tool for changes to an existing plan — use propose_plan_edit instead. This tool will error if a draft plan already exists in the conversation.",
    inputSchema: z.object({
      // ── v5 cosmetic fields ──
      restraint_reasons: z.array(z.object({
        not_doing: z.string(),
        reason: z.string().max(160),
      })).optional().describe("v5 only: optional plain-language reasoning for restraint items (e.g., 'option_b_parallel_adset_angle_testing' → 'Daily budget too low to support parallel angle testing reliably.'). No numbers."),

      // ── v4 fields (kept optional for LEADS/APP; defaulted from prefilled when missing) ──
      campaign_name: z.string().optional().describe("Descriptive campaign name (v4 only; v5 uses prefilled)"),
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).optional(),
      budget_cents: z.number().int().positive().optional().describe("Budget in cents (e.g. 5000 = $50)"),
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
      audience_description: z.string().optional().describe("Target audience description"),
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
      asset_ids: z.array(z.string()).optional().default([]).describe("Asset UUIDs the user #-mentioned during plan chat — carry through to plan_data so the creative phase can preload them"),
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
      // TRUE basket AOV in cents (store/order average) — DISPLAY/CONTEXT only,
      // never the break-even base. Nullish; null when the product has no basket AOV.
      aov_cents: z.number().int().min(0).nullish().describe("TRUE basket AOV in cents (store average) — display only, not the break-even base"),
      // Per-order revenue for the VALUE side (break-even / target CPA / ROAS).
      // The honest SoT: unit price by default, raised only by a per-plan or
      // measured override. Break-even math reads THIS, not aov_cents or price_cents.
      revenue_per_order_cents: z.number().int().min(0).nullish().describe("Per-order revenue for break-even math — unit price by default, raised by a measured/override AOV"),
      revenue_source: z.string().nullish().describe("Where revenue_per_order_cents came from (product_price | product_basket_aov | past_campaign_aov)"),
      // Unit price in cents — passed through from the user's selected products row.
      // The ACQUISITION side (funnel CVR/events) keys on this. Persisted for the brief.
      price_cents: z.number().int().min(0).nullish().describe("Product unit price in cents — from the selected products row"),
      // Phase 4C: learning-derived fields. AI must pass these through verbatim
      // from the prefilled values. They are nullish — absent for first-time campaigns.
      expected_cpa_cents: z.number().int().min(0).nullish().describe("Historical-blend expected CPA from prefilled.expected_cpa_cents"),
      expected_cpa_confidence: z.enum(["high", "med", "low"]).nullish().describe("Confidence label from prefilled.expected_cpa_confidence"),
      suggested_angle: z.string().nullish().describe("Prior winning angle for this product from prefilled.suggested_angle"),
      suggested_angle_rationale: z.string().nullish().describe("Plain-language justification from prefilled.suggested_angle_rationale"),
    }),
    execute: async (rawArgs) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      // v5-only gate. Non-SALES/ecom_dtc paths shouldn't reach plan generation,
      // but if a non-v5 prefilled slips through, do not fall back to v4 — the
      // table is v5-only going forward. Tell the user it's coming soon instead
      // of silently producing a deprecated v4 plan.
      if (!isV5) {
        return JSON.stringify({
          error: "v5_path_only",
          say_to_user:
            "Plans for this campaign type are coming soon — right now Blot only generates plans for ecommerce (DTC) sales campaigns. I'll let you know when other paths are ready.",
        });
      }

      // restraint_reasons are COSMETIC (plain-language "what we're NOT doing").
      // The strategist is told to keep numbers out — Blot computes thresholds —
      // but an occasional numeric leak (e.g. "holding at $500/day, not the
      // recommended $635") must NOT nuke the whole plan build. Drop the offending
      // reasons and proceed; failing a plan over a cosmetic field is the worse bug.
      const NUMERIC_LEAK = /\$\s?\d|\d\s?%|\d+\s?(cpa|roas|cpc|cpm|atc|cvr)/i;
      if (Array.isArray(rawArgs.restraint_reasons)) {
        rawArgs.restraint_reasons = rawArgs.restraint_reasons.filter(
          (r) => !(r?.reason && NUMERIC_LEAK.test(r.reason)),
        );
      }

      // Defaults from prefilled when LLM omitted v4 args (v5 path leaves them empty).
      const args = {
        ...rawArgs,
        campaign_name: rawArgs.campaign_name || prefilled?.campaign_name || "Campaign",
        objective: rawArgs.objective || prefilled?.objective || "LEADS",
        budget_cents: rawArgs.budget_cents || prefilled?.budget_cents || 0,
        budget_period: rawArgs.budget_period || prefilled?.budget_period || "daily",
        audience_description: rawArgs.audience_description || prefilled?.audience_description || "",
        audience_type: rawArgs.audience_type || prefilled?.audience_type || "cold",
        margin_percent: rawArgs.margin_percent ?? prefilled?.margin_percent ?? null,
        aov_cents: rawArgs.aov_cents ?? prefilled?.aov_cents ?? null,
        revenue_per_order_cents: rawArgs.revenue_per_order_cents ?? prefilled?.revenue_per_order_cents ?? null,
        revenue_source: rawArgs.revenue_source ?? prefilled?.revenue_source ?? null,
        price_cents: rawArgs.price_cents ?? prefilled?.price_cents ?? null,
        schedule: rawArgs.schedule || prefilled?.schedule || {},
        image_urls: rawArgs.image_urls || prefilled?.image_urls || [],
        asset_ids: rawArgs.asset_ids?.length ? rawArgs.asset_ids : (prefilled?.asset_ids || []),
        product_groups: rawArgs.product_groups || prefilled?.product_groups || [],
        user_goal_label: rawArgs.user_goal_label || prefilled?.user_goal_label || "",
        user_inferred_goal: rawArgs.user_inferred_goal || prefilled?.user_inferred_goal || "",
        user_experience_level: rawArgs.user_experience_level || prefilled?.user_experience_level || "new",
        decision_framework: rawArgs.decision_framework || [],
        kpis: rawArgs.kpis || [],
        scaling_notes: rawArgs.scaling_notes || "",
        expected_cpa_cents: rawArgs.expected_cpa_cents ?? prefilled?.expected_cpa_cents ?? null,
        expected_cpa_confidence: rawArgs.expected_cpa_confidence ?? prefilled?.expected_cpa_confidence ?? null,
        suggested_angle: rawArgs.suggested_angle ?? prefilled?.suggested_angle ?? null,
        suggested_angle_rationale: rawArgs.suggested_angle_rationale ?? prefilled?.suggested_angle_rationale ?? null,
      };

      const metaObjective = BLOT_TO_META[args.objective] || "OUTCOME_LEADS";
      // Upper-funnel objectives (Traffic / Engagement / Awareness) have no
      // conversion value. All the cost-per-sale math below (break-even, target
      // CPA, purchase-funnel profitability, ~50-conversions/week learning-phase
      // viability) is meaningless for them and would persist phantom sale
      // numbers onto the plan — and into the analysis ledger. Gate it: these
      // objectives keep their CPA fields null (honest) and are judged on the
      // builder's cost-per-result instead.
      const isUpperFunnel = isUpperFunnelObjective(metaObjective);
      // Flight length — resolved ONCE here (LLM-decided in schedule; 14-day
      // default only when unset) and threaded to every consumer below (budget
      // conversion, predictions, creative capacity, economics rollup). Previously
      // three sites recomputed `schedule?.duration_days || 14` independently,
      // which drifts the moment any of them is fed a different value.
      const durationDays = args.schedule?.duration_days || 14;
      const dailyBudgetCents = toDailyCents(args.budget_cents, args.budget_period, durationDays);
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

      // ── Ad-set count of the structure that ACTUALLY SHIPS ──────────────────
      // The economics below (viability, creative capacity, learning floor, test
      // size) divide budget across ad sets and size the ~50-events/week learning
      // floor PER ad set — so they must use the count of the plan that ships,
      // i.e. the ARTICULATED plan's, which overrides the deterministic `adSets`
      // baseline further down. buildCampaignStructure runs with cohort:null, so
      // its baseline is ALWAYS 1 ad set even when the real plan runs
      // prospecting + retention (2). Reading adSets.length here under-counted
      // every retention plan — halving the per-ad-set budget the math assumed.
      // Read the final count once, up front. (The articulated plan always
      // exists on the live path; the tool's caller errors out before here when
      // it doesn't, so adSets is only the legacy fallback.)
      const finalAdSetCount = Math.max(
        (prefilled?.proposed_plan?.campaigns?.length
          ? getAdSetsFromPlan({ campaigns: prefilled.proposed_plan.campaigns })
          : adSets).length,
        1,
      );

      // ── DETERMINISTIC: Success metrics ──
      // Break-even keys on revenue_per_order_cents — the honest per-order revenue
      // (unit price by default; a measured/override AOV can raise it). Resolve
      // defensively: explicit revenue_per_order → unit price → basket AOV last
      // resort, matching resolveRevenuePerOrder. The store basket AOV (args.aov_cents)
      // is NEVER the break-even base — it's display context only. `priceCents` is the
      // UNIT PRICE, which the acquisition/funnel side keys on.
      const basketAovCents = args.aov_cents || null;
      const priceCents = args.price_cents || null;
      const revenuePerOrderCents =
        args.revenue_per_order_cents || priceCents || basketAovCents || null;
      // Break-even / target CPA multiply the per-order revenue, not the basket AOV.
      const aovCents = revenuePerOrderCents;
      const marginPercent = args.margin_percent || null;
      let targetRoas = null;
      // NOTE: `targetCpaCents` here holds the BREAK-EVEN CPA (aov × margin) — it
      // is the max-tolerable-CPA anchor the internal feasibility fallbacks use
      // (optimization-event cascade, creative capacity, learning phase). It is
      // NOT the buffered target. The persisted `success_metrics.target_cpa_cents`
      // field (the buffered target, aov × margin × 0.70) is computed separately
      // as `bufferedTargetCpaCents` below, so the field name and its value agree
      // and match buildSalesPlan + the dashboard's economics.targetCpaCents.
      let targetCpaCents = null;
      let bufferedTargetCpaCents = null;

      // Skip entirely for upper-funnel — there is no sale to break even on, so
      // both stay null (the honest value the ledger + brief should show).
      if (!isUpperFunnel && marginPercent && marginPercent > 0) {
        targetRoas = Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10;
      }
      if (!isUpperFunnel && aovCents && aovCents > 0 && marginPercent && marginPercent > 0) {
        targetCpaCents = calculateBreakEvenCPA(aovCents, marginPercent);
        bufferedTargetCpaCents = computeTargetCpa(aovCents, marginPercent);
      }

      // ── Optimization event — resolved ONCE, LLM-owned ──
      // The strategist (LLM) chooses the conversion event during articulation; it
      // lands in proposed_plan and is the source of truth. We resolve it HERE,
      // before the derived fields (creative capacity, learning phase, decision
      // whys), so the whole plan is computed from the SAME event it actually runs
      // — no compute-from-a-default-then-override-the-headline split that left the
      // learning-phase math describing one event and the headline showing another.
      // Fallback when there's no articulated plan: the deterministic feasibility
      // cascade (PURCHASE only when the budget feeds ~50 events/week, else step
      // down) — NOT the legacy `>=5` rule, which contradicted the chat + the
      // documented 50-event learning threshold.
      const industryCategory = brandKit?.industry || businessProfile?.industry || null;
      /**
       * ⚠️ SEEDED FROM THE OBJECTIVE, NOT FROM "PURCHASE".
       *
       * The refinement below only runs for OUTCOME_SALES, so every other objective kept
       * whatever this line said — and this line said PURCHASE. A Leads plan was written
       * to `plan_data.optimization_event` as a purchase campaign. Push survives it
       * (resolveOptimization clamps a leftover event back to one the objective can
       * legally run), which is exactly why it went unnoticed: the plan document, the
       * brief and the ledger all carried the wrong event while the campaign itself ran
       * the right one.
       */
      let optimizationEvent = defaultOptimizationEvent(metaObjective);
      let optimizationEventDetail = null;
      if (metaObjective === "OUTCOME_SALES") {
        const budgetImpact = computeBudgetImpact({
          dailyCents: dailyBudgetCents,
          objectiveKey: metaObjective,
          // Acquisition/funnel side keys on the UNIT PRICE (what the customer
          // evaluates at click), not the per-order revenue — a measured override
          // that raises break-even must not distort the events estimate.
          priceCents: priceCents || aovCents,
          marginPercent,
          industryCategory,
        });
        const weeklyPurchases = Math.round(budgetImpact.estimatedWeeklyEvents);
        const weeklyAtc = Math.round(weeklyPurchases * 4);
        const articulatedEvent =
          prefilled?.proposed_plan?.campaigns?.[0]?.ad_sets?.[0]?.optimization_event || null;
        optimizationEvent = articulatedEvent
          ? articulatedEvent
          : computeOptimizationEvent(dailyBudgetCents, targetCpaCents);
        optimizationEventDetail = {
          chosen: optimizationEvent,
          reason: articulatedEvent
            ? "strategist_choice"
            : optimizationEvent === "PURCHASE"
              ? "sufficient_volume"
              : "insufficient_purchase_volume",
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

      // Canonical projected CPA = the conversation's committed midpoint (from
      // budgetRec, itself pin-aware). This is the ONE cost-per-sale the whole
      // plan exposes — chat advice, the profit projection, the learning-phase
      // floor, and the headline all read it, so they can't diverge. Resolved
      // here (before predictions) so predictions itself can be built from it.
      const canonicalBudgetRec = workingDraft?.blot_decisions?.budget_recommendation || null;
      const canonicalCpaCents = canonicalBudgetRec?.projected_cpa_cents > 0
        ? canonicalBudgetRec.projected_cpa_cents
        : null;

      // Profitability is a conversion concept (projected sales × margin vs
      // spend). Upper-funnel has no sale, so leave predictions null rather than
      // project phantom purchases the brief + ledger would then treat as real.
      // When we have a committed CPA (often empirical — this product's own past
      // campaigns), the profit projection is built FROM it and OVERRIDES the
      // industry cpm/ctr/cvr funnel, so projected sales / ROAS / verdict agree
      // with the pinned cost per sale. The funnel path is the fallback only when
      // no committed CPA exists.
      const predictions = isUpperFunnel
        ? null
        : canonicalCpaCents
          ? computeProfitabilityFromCpa({
              cpaCents: canonicalCpaCents,
              aovCents,
              marginPercent,
              dailyBudgetCents,
              durationDays,
            })
          : computeProfitabilityCheck({
              aovCents,
              marginPercent,
              cpmCents: resolvedMetrics.cpmCents,
              ctrPct: resolvedMetrics.ctrPct,
              cvrPct: resolvedMetrics.cvrPct,
              dailyBudgetCents,
              durationDays,
            });

      // ── DETERMINISTIC: Metric anomaly snapshot ──
      // When past Meta calibration was used (pastWeight > 0), capture the
      // user's raw past metrics alongside industry baselines + the two
      // recommended-daily numbers (industry-only vs blended) so the alert
      // builder can flag >2× divergence without re-running the math. Persisted
      // on plan_data because the alerts surface reads from there directly.
      let metricAnomaly = null;
      const usedPastCalibration = !!(calibratedMetrics && resolvedMetrics.pastWeight > 0);
      if (usedPastCalibration && benchmarkMetrics?.cpmCents != null) {
        const userCpa = projectCpaFromFunnel({
          cpmCents: calibratedMetrics.meta_cpm_cents,
          ctrPct: calibratedMetrics.meta_ctr_pct,
          cvrPct: calibratedMetrics.meta_cvr_pct,
        });
        const industryCpa = projectCpaFromFunnel({
          cpmCents: benchmarkMetrics.cpmCents,
          ctrPct: benchmarkMetrics.ctrPct,
          cvrPct: benchmarkMetrics.cvrPct,
        });
        const adSetCount = finalAdSetCount;
        // Daily that funds 50 events/week per ad set at each CPA. Matches the
        // formula in computeRecommendedTotalBudget so the user sees the same
        // numbers they'd see if they ran the slider with vs without past data.
        const dailyAt = (cpa) => cpa > 0 ? Math.ceil((50 * cpa * adSetCount) / 7) : null;
        metricAnomaly = {
          user: {
            cpm_cents: calibratedMetrics.meta_cpm_cents,
            ctr_pct: calibratedMetrics.meta_ctr_pct,
            cvr_pct: calibratedMetrics.meta_cvr_pct,
            cpa_cents: userCpa,
          },
          industry: {
            cpm_cents: benchmarkMetrics.cpmCents,
            ctr_pct: benchmarkMetrics.ctrPct,
            cvr_pct: benchmarkMetrics.cvrPct,
            cpa_cents: industryCpa,
          },
          industry_recommended_daily_cents: dailyAt(industryCpa),
          user_blended_recommended_daily_cents: dailyAt(resolvedMetrics.cpmCents
            ? projectCpaFromFunnel({
                cpmCents: resolvedMetrics.cpmCents,
                ctrPct: resolvedMetrics.ctrPct,
                cvrPct: resolvedMetrics.cvrPct,
              })
            : null),
          past_weight: resolvedMetrics.pastWeight,
        };
      }

      // ── DETERMINISTIC: Learning phase viability ──
      // resolvedBenchmarks unlocks funnel-derived CPA (the honest cost
      // projection) instead of the previous break-even CPA fallback. Same
      // numbers that drive `predictions` and the alerts section, so all three
      // surfaces now agree on what Meta will likely charge per sale.
      // Upper-funnel has no conversion target, so the ~50-conversions/week
      // viability check doesn't apply — leave it null.
      const viability = isUpperFunnel
        ? null
        : learningPhaseViabilityCheck({
            dailyBudgetCents,
            currency: contextSnapshot?.meta?.ad_account_currency || "USD",
            targetCpaCents,
            adSetCount: finalAdSetCount,
            metaObjective,
            industryCategory: brandKit?.industry || businessProfile?.industry || null,
            brandKit,
            resolvedBenchmarks: {
              cpmCents: resolvedMetrics.cpmCents,
              ctrPct: resolvedMetrics.ctrPct,
              cvrPct: resolvedMetrics.cvrPct,
            },
            // User-acknowledged industry vs product_type conflict from intake. When
            // set, suppresses inferred-from-industry recommendations (e.g. SaaS →
            // Switch to Leads) for users whose campaign isn't actually a SaaS funnel.
            businessModelOverride: prefilled?.business_model_override || prefilled?.business_model_used || null,
          });

      // ── DETERMINISTIC: Creative capacity ──
      // Use projected CPA (what Meta will likely charge) rather than break-even
      // CPA (max tolerable). Break-even CPA for high-AOV products can be $100+,
      // making the min-spend-per-creative unrealistically large and capping
      // creatives at 2. Projected CPA from profitability check uses industry
      // benchmarks and reflects actual expected cost. durationDays resolved once
      // at the top of execute. canonicalCpaCents resolved above (before
      // predictions). projectedCpaCents = the committed CPA, falling back to the
      // predictions-implied CPA, then break-even, only when it's absent.
      const projectedCpaCents = canonicalCpaCents
        ?? (predictions?.projectedConversions > 0
          ? Math.round(predictions.totalSpendCents / predictions.projectedConversions)
          : targetCpaCents);
      const budgetCreativeCapacity = computeCreativeCapacity({
        dailyBudgetCents,
        targetCpaCents: projectedCpaCents || targetCpaCents,
        adSetCount: finalAdSetCount,
        optimizationEvent,
        durationDays,
      });
      // Conversion-based signal facts persisted alongside the dollar capacity.
      // Additive — does NOT change the decided counts. They let downstream
      // surfaces (brief, creative phase) be honest about whether the budget can
      // actually test DISTINCT ANGLES (each isolated cell clearing ~50
      // events/week) or only creative EXECUTION at this volume.
      const testSizeFacts = computeTestSize({
        dailyBudgetCents,
        projectedCpaCents: projectedCpaCents || targetCpaCents || null,
        durationDays,
        adSetCount: finalAdSetCount,
      });
      // The plan commits ONLY the ad count, and SIZES IT ITSELF from the budget
      // (budgetCreativeCapacity) — ad count is a plan output shown on the brief,
      // not a planning-conversation decision. agreedAdCount is honored only as a
      // USER OVERRIDE (the user explicitly named a count); absent that it's 0 and
      // the deterministic budget capacity is the number.
      // ANGLES ARE NOT DECIDED HERE. How many distinct angles those ads test is
      // a creative-phase decision Blot makes from the budget + ad count + signal
      // facts — a small budget tests one angle's execution; a larger one can
      // read several. Keeping the angle count out of the plan removes the second
      // number that used to drift against the creative phase (the "1 angle in
      // the brief, 2 after generation" bug).
      const agreedAdCount = Number(workingDraft?.user_inputs?.agreed_ad_count) || 0;
      const userCreativeCount = Number(workingDraft?.user_inputs?.user_creative_count) || 0;
      // Ads the user PROVIDED a creative for — a hard floor the readability
      // ceiling must not clamp away (the "confirmed 2 ads, plan built 1" bug).
      // Authoritative asset-mapping count from build_campaign; 0 on the plan-only
      // path (no creatives yet) = no floor, behavior unchanged.
      const providedCreativeFloor = Number(workingDraft?.user_inputs?.provided_creative_count) || 0;

      const totalCreatives = agreedAdCount > 0 ? agreedAdCount : budgetCreativeCapacity.total_creatives;
      const creativeCapacity = {
        ...budgetCreativeCapacity,
        total_creatives: totalCreatives,
        // null = "angles not decided yet". getAdAndAngleCounts reports 0 so no
        // surface shows a committed angle number until the creative phase sets
        // it (via syncPlanCounts). Do NOT re-add a budget-derived angle here.
        suggested_angles: null,
        variants_per_angle: null,
        recommended_creatives: budgetCreativeCapacity.total_creatives,
        // Signal facts the creative phase reasons about when it DECIDES angles.
        // clears_learning_phase=false → the budget can't push an ad set to ~50
        // events/week, so it tests creative execution (one angle), not a clean
        // read on distinct angles. affordable_clean_cells = how many isolated
        // angle reads the volume could support. projected_cpa lets the creative
        // phase size from the same cost-per-sale the plan sized against.
        clears_learning_phase: testSizeFacts.clears_learning_phase,
        affordable_clean_cells: testSizeFacts.affordable_clean_cells,
        projected_conversions_per_week: testSizeFacts.projected_conversions_per_week,
        projected_cpa_cents: projectedCpaCents || targetCpaCents || null,
      };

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
      // projectedCpaCents (the committed pin/cascade CPA) drives events/day +
      // the min-daily floor, so this block matches the chat advice and the
      // headline CPA instead of re-deriving from the funnel.
      const learningPhase = buildLearningPhase({
        dailyBudgetCents,
        targetCpaCents,
        adSetCount: finalAdSetCount,
        optimizationEvent,
        durationDays,
        predictions,
        projectedCpaCents: canonicalCpaCents,
      });

      // ── DETERMINISTIC: Game plan with checkpoint schedule ──
      const audienceStrategy = deriveAudienceStrategy(adSets);
      /**
       * ⚠️ WHAT ONE RESULT OF THIS CAMPAIGN COSTS TO BREAK EVEN ON — not what one SALE
       * does. `targetCpaCents` above is aov × margin, which is a sale, and on a LEADS
       * campaign the two differ by the close rate. Feeding the sale number to the
       * scale/pause rules is how a brief came to say "scale when a lead costs under
       * $29.50" against a real per-lead break-even of $11.06.
       *
       * ⚠️ READ THE HYPOTHESIS FIRST — DO NOT RE-DERIVE IT HERE.
       *
       * This block used to only recompute the number locally from `args`, and the
       * comment claimed it "uses the same valuePerResult helper buildHypothesis
       * uses, so plan-time and the brief cannot disagree." It did not. buildHypothesis
       * passes a fourth argument this call never had — `benchmarkCloseRatePct`, a
       * cited signup-to-paid rate pulled off the bands — so on a LEADS campaign
       * where the owner never stated a close rate, the hypothesis resolves a real
       * per-result value and this recompute resolves null.
       *
       * The consequence shipped: live plan 6dfaf726 carries
       * `expected_unit_economics.break_even_per_result_cents: 1106` and, in the same
       * plan_data, `game_plan.rules_unavailable_reason: "no_per_result_break_even"`
       * with both rule arrays empty. The plan knew a lead breaks even at $11.06 and
       * still told the owner it could not say when to scale or pause.
       *
       * So the hypothesis is now the source and the local recompute is only the
       * fallback for a caller that has no hypothesis (v4). Two producers of one
       * number is what caused this; the fix is to stop being the second producer.
       */
      const resultValue = valuePerResult({
        objective: metaObjective,
        aovCents,
        leadValueCents: args.lead_value_cents || null,
        closeRatePct: args.close_rate_pct || null,
      });
      const breakEvenPerResultCents = resolveBreakEvenPerResult({
        hypothesisCents:
          prefilled?.hypothesis?.expected_unit_economics?.break_even_per_result_cents ?? null,
        resultValue,
        marginPercent,
      });

      const gamePlan = buildGamePlan({
        durationDays,
        userExperienceLevel: args.user_experience_level || "new",
        audienceStrategy,
        optimizationEvent,
        hasPixel: businessProfile?.hasPixel || false,
        targetCpaCents,
        breakEvenPerResultCents,
        expectedCpaCents: args.expected_cpa_cents || null,
        objective: metaObjective,
      });

      // ── Warnings ──
      const warnings = [
        ...(guardrailResult.warnings || []),
        ...(budgetAdequacy?.message ? [budgetAdequacy.message] : []),
        ...(viability?.warning ? [viability.warning] : []),
      ];

      // The account's own currency, so a German plan's headline does not read
      // "$150/day". Stored on plan_data.budget_display at write time.
      const budgetDisplay = formatBudgetDisplay(
        dailyBudgetCents,
        args.budget_period,
        contextSnapshot?.meta?.ad_account_currency || "USD",
      );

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
        // ⚠️ The ad account this plan was built on, so review and push use it rather
        // than whichever account is the default by launch day. The pixel, page and
        // currency above all came from this same account. See planAccessors.
        ad_account_id: contextSnapshot?.meta?.ad_account_id || null,
        // Canonical product object (planAccessors). Composed in composePrefilled
        // from the chosen product row — single home for identity + landing URL.
        product_focus: prefilled?.product_focus || null,
        // The confirmed OFFER (the deal) as a strategic lever — composed in
        // composePrefilled with its economic effect. null when full price.
        offer: prefilled?.offer || null,
        // The initial living plan thread (P7) — the state-triggered watch-fors
        // this plan launches on, seeded in composePrefilled. The analyzer evolves
        // it on every read. null when the objective couldn't be resolved.
        living_state: prefilled?.living_state || null,
        user_goal_label: args.user_goal_label || "",
        user_experience_level: args.user_experience_level,
        schedule: args.schedule || {},
        // Audience
        audience: {
          type: args.audience_type,
          description: args.audience_description,
          geo: audienceConfig?.geo || fallbackGeo(contextSnapshot),
          exclude_existing_customers: audienceConfig?.excludeExistingCustomers || false,
          lookalike: audienceConfig?.lookalike || null,
          retargeting: audienceConfig?.retargeting || null,
          customer_list_audience_id: audienceConfig?.customerListAudienceId || null,
        },
        // Architecture (COMPUTED — Phase 4B multi-campaign)
        campaigns: campaigns,
        structure_decision: structureDecision,
        budget_type: "CBO", // Phase 4: always campaign-level budget
        // No flat ad_sets duplicate — campaigns[] is the canonical ad-set store
        // and every reader goes through getAdSetsFromPlan (v4/v5 collapse §14).
        budget_tier: budgetTier,
        // Optimization event (COMPUTED)
        optimization_event: optimizationEvent,
        optimization_event_detail: optimizationEventDetail,
        // Success (COMPUTED)
        success_metrics: {
          target_roas: targetRoas,
          // target_cpa_cents = the BUFFERED target (aov × margin × 0.70), the
          // field's canonical meaning across buildSalesPlan, the dashboard, and
          // the plan-edit card labeled "target CPA". break_even_cpa_cents is the
          // separate max-tolerable ceiling. Previously this field held break-even
          // under a "target" name — the collision this slice fixes.
          target_cpa_cents: bufferedTargetCpaCents ?? targetCpaCents,
          break_even_cpa_cents: targetCpaCents,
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
        // Asset references captured from #-mentions during plan chat.
        // Surfaces in the [CREATIVE PHASE] context block so Blot knows
        // which assets the user already shared (vs prompting for upload).
        asset_ids: args.asset_ids || [],
        product_groups: args.product_groups || [],
        // Margin + the three honest revenue fields (persisted for updates/
        // regeneration + brief render):
        //   price_cents             — unit price (acquisition base, product truth)
        //   aov_cents               — TRUE basket AOV (display/context only)
        //   revenue_per_order_cents — break-even base (unit price by default)
        margin_percent: marginPercent,
        aov_cents: basketAovCents,
        revenue_per_order_cents: revenuePerOrderCents,
        revenue_source: args.revenue_source || "product_price",
        price_cents: priceCents,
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
        // Metric anomaly snapshot — populated when past Meta calibration drove
        // the recommendation. Drives the buildSanityAnomalyAlert in plan
        // alerts. Null when no past calibration was used.
        metric_anomaly: metricAnomaly,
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
        plan_version: prefilled?.plan_version || null,
        built_at: prefilled?.built_at || null,
        constraint_regime: prefilled?.constraint_regime || null,
        special_ad_categories: prefilled?.special_ad_categories || [],
        campaign: prefilled?.campaign || null,
        ad_sets_v4: prefilled?.ad_sets_v4 || null,
        // economics fields originally came from buildSalesPlan / buildLeadsPlan
        // using target_cpa_cents (break-even, the most optimistic projection).
        // Overwrite with funnel-derived values from `predictions` so every
        // consumer (planViewModel, design fixtures, downstream UI) reads the
        // same numbers as the alerts/structure sections.
        //
        //   projected_weekly_conversions: real funnel projection per week
        //   min_daily_budget_cents: 50 × funnel CPA / 7 (the honest
        //     learning-phase floor — was 5x too low when based on break-even)
        economics: prefilled?.economics
          ? (() => {
              const next = { ...prefilled.economics };
              // Derive weekly conversions + the learning-phase floor from the
              // CANONICAL projected CPA (same number chat showed), via the
              // shared rollup helpers — so min_daily here equals the chat
              // advisor's recommended daily to the dollar. Only when we have a
              // canonical CPA + a real budget/duration.
              if (canonicalCpaCents > 0 && dailyBudgetCents > 0 && durationDays > 0) {
                const pe = projectPlanEconomics({
                  cpaCents: canonicalCpaCents,
                  dailyBudgetCents,
                  durationDays,
                });
                if (pe) {
                  next.projected_weekly_conversions = Math.round(pe.projected_weekly_conversions);
                  // Same helper (+$5 rounding) the chat advisor uses, so the
                  // learning floor matches across surfaces exactly.
                  next.min_daily_budget_cents = recommendedLearningDailyCents(canonicalCpaCents);
                }
              } else if (predictions?.projectedConversions != null && predictions?.totalSpendCents && dailyBudgetCents > 0) {
                // Fallback (no canonical CPA — e.g. a projection-less build):
                // keep the prior funnel-derived behavior.
                const durationFromPredictions = predictions.totalSpendCents / dailyBudgetCents;
                if (durationFromPredictions > 0) {
                  next.projected_weekly_conversions = Math.round(
                    (predictions.projectedConversions / durationFromPredictions) * 7
                  );
                  const funnelCpaCents = Math.round(
                    predictions.totalSpendCents / predictions.projectedConversions
                  );
                  if (funnelCpaCents > 0) {
                    next.min_daily_budget_cents = Math.ceil((50 * funnelCpaCents) / 7);
                  }
                }
              }
              return next;
            })()
          : null,
        cohort: prefilled?.cohort || null,
        audit: prefilled?.audit || null,

        // ── v5 fields (additive; only populated when prefilled.plan_version === "5.0") ──
        // Master doc Section 3. v4 fields above stay populated for backward compat.
        ...(isV5 ? mergeV5Fields(prefilled, rawArgs) : {}),
      };

      // ── LLM strategist override (Phase 6 — strategist refactor) ──────────
      // When the strategist articulator produced a structured plan, that plan
      // is the source of truth for delivery_type, advantage_audience flag,
      // excluded_custom_audiences, optimization_event, and ad_set composition.
      // We translate it into the legacy plan_data shape and merge ONLY the
      // structure/targeting fields — keeping the v4-built creative_capacity,
      // decision_whys, game_plan, learning_phase intact for the dashboard.
      if (prefilled?.proposed_plan?.campaigns?.length) {
        const llmPlanData = llmPlanToPlanData(prefilled.proposed_plan, {
          workingDraft,
          contextSnapshot,
          decisionContext: prefilled.decision_context,
          // Pass the full persisted budget_recommendation so buildDecisionNotes
          // can read funnel_estimate.caveats (drives the seasonality note).
          // Falls back to a reconstructed minimal shape if the working_draft
          // doesn't have a persisted budget_recommendation — buildDecisionNotes
          // degrades gracefully (caveats array empty, seasonality skipped).
          computeBudgetRec: workingDraft?.blot_decisions?.budget_recommendation || {
            target_cpa_cents: bufferedTargetCpaCents ?? targetCpaCents,
            break_even_cpa_cents: targetCpaCents,
            projected_cpa_cents: predictions?.cpaCents ?? null,
            projected_confidence: predictions?.confidence ?? null,
          },
        });
        if (llmPlanData) {
          // Replace structure-defining fields. The LLM-articulated plan wins
          // because it incorporates the decision_context recommendation
          // (delivery_type, optimization_event, audience flags). campaigns[] is
          // the single canonical ad-set store — no flat planData.ad_sets
          // duplicate is written (readers go through getAdSetsFromPlan).
          planData.campaigns = llmPlanData.campaigns;
          planData.optimization_event = llmPlanData.campaigns[0]?.ad_sets?.[0]?.optimization_event || planData.optimization_event;
          planData.restraint_reasons = llmPlanData.restraint_reasons || [];
          planData.decision_context = prefilled.decision_context || null;
          planData.proposed_plan_meta = prefilled.proposed_plan_meta || null;
          // The v5 brief reads these CPA + reasoning fields at the TOP LEVEL of
          // plan_data (buildV5ViewModel in planViewModel.js). They were computed
          // by llmPlanToPlanData and then dropped — only structure fields above
          // were merged — so the brief rendered empty CPAs and no decision notes.
          // Merge them now (nullish-coalesce so a missing strategist value keeps
          // any v4-built fallback rather than blanking it). This is what makes the
          // midpoint expected-CPA narration and the seasonality / no-past-buyers
          // notes actually appear on the plan.
          planData.target_cpa_cents = llmPlanData.target_cpa_cents ?? planData.target_cpa_cents;
          planData.break_even_cpa_cents = llmPlanData.break_even_cpa_cents ?? planData.break_even_cpa_cents;
          planData.expected_cpa_cents = llmPlanData.expected_cpa_cents ?? planData.expected_cpa_cents;
          planData.expected_cpa_confidence = llmPlanData.expected_cpa_confidence ?? planData.expected_cpa_confidence;
          planData.expected_cpa_source = llmPlanData.expected_cpa_source ?? planData.expected_cpa_source;
          planData.sub_niche = llmPlanData.sub_niche ?? planData.sub_niche;
          planData.decision_notes = llmPlanData.decision_notes || [];
          // Track how many ads are the user's own creatives so the brief shows the
          // breakdown ("X ads — Y yours, Z to generate") and the Creatives step
          // knows to seed from the user's set.
          if (userCreativeCount > 0) {
            planData.user_creative_count = userCreativeCount;
          }
          planData.structure_decision = {
            type: "llm_articulated",
            reasoning: prefilled.proposed_plan_meta?.source || "llm_strategist",
            ad_set_count: getAdSetsFromPlan(planData).length,
          };
        }
      }

      // ── Headline expected CPA = the committed projection ─────────────────
      // expected_cpa_cents is a top-level headline the brief + ledger read.
      // Historically it came from prefillPlanFields' OWN past-campaign blend,
      // which could differ from the pinned/cascade CPA the rest of the plan uses
      // — the "$9 pin vs $19 headline" split dogfooding surfaced. Override it
      // with the canonical projection so every CPA surface on the plan reads one
      // number. Confidence maps moderate→med to match the field's enum. Only
      // for conversion objectives (canonicalCpaCents present).
      if (canonicalCpaCents > 0) {
        planData.expected_cpa_cents = canonicalCpaCents;
        const conf = canonicalBudgetRec?.projected_confidence;
        const mappedConf = conf === "moderate" ? "med" : conf;
        if (mappedConf) planData.expected_cpa_confidence = mappedConf;
      }

      // ── Blot's decided ad count (BOTH plan paths) ────────────────────────
      // Blot owns the ad count (like duration) — honor it, clamped to [1,
      // signal ceiling]: floor 1 (an honest single ad beats a starved two-ad
      // "test" when the budget only reads one — same rule as computeAdsPerAdSet
      // in slice 1; NO forced minimum of 2), ceiling = the most ads the budget +
      // AOV-derived CPA can each give enough signal to read (max_ads_for_signal).
      // Runs AFTER both branches converge, on the final planData.campaigns, so it
      // applies whether the plan came from the adaptive strategist OR the
      // deterministic fallback. Sets BOTH fields getAdAndAngleCounts can read —
      // ads_per_ad_set (priority 2, the deterministic path's field) and
      // creative_brief.ad_count (priority 3, the adaptive path's field) — so the
      // decided count can't be shadowed by a stale ads_per_ad_set. Targets the
      // cold / prospecting ad set (the test).
      // Run when Blot decided a count OR the user provided creatives (the floor
      // must apply even if Blot passed no explicit ad_count). The floor lifts the
      // count back up over the readability ceiling so a provided creative is never
      // dropped; generated ads beyond the floor still respect readability.
      const decidedForClamp = agreedAdCount > 0 ? agreedAdCount : providedCreativeFloor;
      if (decidedForClamp > 0) {
        // Bound Blot's decided count by PHYSICAL delivery (what the budget can each
        // fund), not the clean-read signal ceiling — Blot may run more ads than
        // read cleanly for a directional read. Mirrors computeAdsPerAdSet so the
        // two clamp sites can't disagree. (max_ads_for_signal stays the REFERENCE
        // Blot reasons from + the brief surfaces, not a silent reducer.)
        const clampedAdCount = clampDecidedAdCount({
          decided: decidedForClamp,
          ceiling: physicalAdCeiling(dailyBudgetCents),
          floorAdCount: providedCreativeFloor,
        });
        for (const c of planData.campaigns || []) {
          const sets = c.ad_sets || [];
          const cold = sets.find((a) => (a.role || a.audience_type) === "cold") || sets[0];
          if (cold) {
            cold.ads_per_ad_set = clampedAdCount;
            cold.creative_brief = { ...(cold.creative_brief || {}), ad_count: clampedAdCount };
            break;
          }
        }
      }

      // ── ONE SOURCE OF TRUTH for ad count ─────────────────────────────────
      // The ad sets are the single source: their count is sized by
      // computeAdsPerAdSet from budget + the AOV-derived target CPA (floor 2),
      // and getAdAndAngleCounts reads it. Mirror that number onto the otherwise-
      // shadowed creative_capacity.total_creatives so the two can never disagree
      // — this retires computeCreativeCapacity's competing ad-count (the "two
      // engines" drift). creative_capacity keeps its angle SIGNAL facts
      // (clears_learning_phase, affordable_clean_cells, …); only its ad count is
      // reconciled to the source.
      const canonicalAdCount = getAdAndAngleCounts(planData).adCount;
      if (canonicalAdCount > 0 && planData.creative_capacity) {
        planData.creative_capacity.total_creatives = canonicalAdCount;
        planData.creative_capacity.recommended_creatives = canonicalAdCount;
      }

      // ── Surface silent clamps / fallbacks on the brief the user approves ──
      // Some deterministic adjustments (landing-page → homepage fallback) only
      // happen at push, invisible on the approved brief. Derive decision_notes
      // for them from the FINAL plan_data + intent so the owner sees them before
      // approving. Additive — appended to whatever buildDecisionNotes produced.
      // ⚠️ RESOLVED BY THE SHARED HELPER, NOT INLINE. This line used to read
      // `businessProfile?.source_url || businessProfile?.url || brandKit?.url` and NONE of those
      // three keys exists on the objects this tool is handed, so it was null on every plan ever
      // built — which silently disabled both the homepage-fallback warning below and the whole
      // landing-page read when a plan had no product page of its own. See resolveBusinessHomepage.
      const businessUrl = resolveBusinessHomepage(businessProfile, brandKit);
      // planData, not just the objective: a LEADS campaign pointing at an on-site form has a real
      // page behind it, and reading the objective alone skipped it.
      const usesWebsiteDestination = planUsesWebsiteDestination(args.objective, planData);
      const clampNotes = deriveClampNotes({ planData, businessUrl, usesWebsiteDestination });
      if (clampNotes.length) {
        planData.decision_notes = [...(planData.decision_notes || []), ...clampNotes];
      }

      // ── OPEN the destination before the owner approves ───────────────────
      // Until now the landing URL rode through the plan as a string nobody ever fetched, so Blot
      // could push a campaign at a dead link or at a page selling something else entirely. This
      // runs the SAME analysis the Landing Page panel runs (auditLandingPage, via pageAuditStore),
      // reusing a read of this page from the last week rather than paying for it twice, and stores
      // it so the owner can open the whole thing from the chat pill afterwards. Never blocks and
      // never throws — a launch must not depend on Firecrawl being up.
      try {
        const { notes: destinationNotes, check } = await checkPlanDestination({
          planData,
          businessUrl,
          usesWebsiteDestination,
          objective: args.objective,
          // Lights the build checklist's "Checking your landing page" step at the moment the
          // check actually commits to a URL. Supplied by the chat plan build; absent for every
          // other caller, which is why the check treats it as optional.
          onStart: onDestinationCheckStart,
          // ⚠️ WITHOUT THESE THE PAGE IS STILL READ AND STILL JUDGED — it just leaves nothing the
          // owner can open and nothing the next build can reuse. That degradation is deliberate
          // (a caller with no session still gets its findings), which is exactly why passing them
          // has to be remembered here: the failure is invisible, a build where the pill never
          // appears and nobody is told why.
          supabase,
          userId,
          // The vision read is the expensive half and it bills against the owner. The scrape rides
          // the ambient meter runBlot opens around the whole turn; this one has to be explicit.
          meter: meterForLLM({ userId, supabase }, "page_audit"),
        });
        if (destinationNotes.length) {
          planData.decision_notes = [...(planData.decision_notes || []), ...destinationNotes];
        }
        // Stamp the OUTCOME, not just the complaints. decision_notes only carry problems, and
        // they surface three clicks deep in the reasoning tab — so a page that checked out fine
        // left no trace anywhere and the owner couldn't tell it had been looked at. The Review
        // step reads this record and reports either way, right where they launch.
        if (check) planData.destination_check = check;
      } catch (err) {
        console.warn("[proposePlanDocument] destination check failed:", err.message);
      }

      // ── special_ad_categories decided HERE (the plan), not at push ───────
      // SAC (HOUSING / EMPLOYMENT / CREDIT / etc.) is legally load-bearing and
      // belongs on the plan the user approves — not silently recomputed at push
      // from the brand's industry. structureToProposedPlan hardcodes [], so
      // populate it now from the same resolver push used, per campaign. Push
      // then READS this (falling back to its own resolve only for legacy plans
      // that predate this). Same inputs → same value, so no behavior change;
      // the win is one source of truth + an auditable, approved value.
      const sac = resolveSpecialAdCategories(brandKit || {}, planData.sub_niche || brandKit?.sub_niche || null);
      for (const c of planData.campaigns || []) {
        c.special_ad_categories = sac;
      }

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
          // A draft plan already exists for this conversation — this call is a
          // duplicate/retry build (e.g. an earlier attempt persisted a draft,
          // then the model or user triggered another build). Do NOT overwrite it
          // and do NOT dead-end the user with a bare error (the old behavior
          // dropped through the chain as {error} with no plan_id, so no plan card
          // ever rendered — the "View plan button never appears" bug). Instead,
          // surface the EXISTING plan as-is so the plan card still renders. Any
          // real CHANGE still goes through propose_plan_edit (HITL) — the `note`
          // tells the model to route there when the user actually wanted an edit.
          const { data: existingPlan } = await supabase
            .from("campaign_plans")
            .select("id, plan_data, campaign_entity_id")
            .eq("id", existing.id)
            .eq("user_id", userId)
            .maybeSingle();
          if (existingPlan?.plan_data) {
            return JSON.stringify({
              plan_id: existingPlan.id,
              plan_data: existingPlan.plan_data,
              campaign_entity_id: existingPlan.campaign_entity_id,
              campaign_name: existingPlan.plan_data?.campaign_name || args.campaign_name,
              already_existed: true,
              note: "A draft plan already existed in this conversation, so it was surfaced unchanged (no new plan was created and nothing was overwritten). If the user asked for a CHANGE, call propose_plan_edit to apply it via the HITL approval card.",
            });
          }
          // Couldn't load the existing plan — fall back to the original hard error.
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
            ? `${args.campaign_name} | ${campaignEntry.purpose}`
            : args.campaign_name;
          const { data: campaign, error: campaignErr } = await supabase
            .from("campaigns")
            .insert({
              user_id: userId,
              name: campaignLabel,
              status: "planning",
              source: "blot",
              campaign_role: campaignEntry.campaign_role,
              // Durable product linkage on the entity row. The learnings capture
              // (writeProductLearnings) falls back to this when plan_data carries
              // no product fields — without it, learnings land product_id null
              // and the product-scoped read-back never sees them.
              product_id: planData.product_focus?.product_id || null,
            })
            .select("id")
            .single();
          if (campaignErr) return JSON.stringify({ error: `Failed to create campaign: ${campaignErr.message}` });
          campaignEntry.campaign_entity_id = campaign.id;
          campaignEntityIds.push({ id: campaign.id, role: campaignEntry.campaign_role });
        }
        campaignEntityId = campaignEntityIds[0].id; // primary for backward compat

        // v5 promotes 5 fields out of plan_data JSONB into top-level columns
        // for queryability. Master doc Section 19 (landed in Phase A).
        // plan_version stays inside plan_data JSONB — it's not a top-level column.
        const v5Cols = isV5 ? {
          playbook_versions: prefilled?.playbook_versions,
          funnel_taxonomy_id: prefilled?.funnel_taxonomy_id,
          source_industry: prefilled?.source_inputs_snapshot?.industry || null,
          source_sub_niche: prefilled?.source_inputs_snapshot?.sub_niche || null,
          source_business_model: prefilled?.source_inputs_snapshot?.business_model || null,
        } : {};
        // The plan is fully built by here (expensive). Retry the final save on a
        // transient network blip so a dropped Supabase connection ("fetch failed")
        // doesn't throw the whole build away and force a manual retry.
        const { data: row, error } = await retryDbWrite(() =>
          supabase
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
              ...v5Cols,
            })
            .select("id")
            .single(),
        );
        if (error) return JSON.stringify({ error: `Failed to save plan: ${error.message}` });
        planId = row.id;
      }

      // (Removed the vestigial intake_state completion stamp — the legacy
      // 5-question machine was write-only; completeness is derived from
      // working_draft via stateHelpers/isIntakeComplete. Nothing reads it.)

      return JSON.stringify({ plan_id: planId, campaign_entity_id: campaignEntityId, campaign_name: args.campaign_name, plan_data: planData, budget_display: budgetDisplay, warnings });
    },
  });
}

/**
 * Merge v5 fields from prefilled into plan_data, applying the LLM cosmetic
 * additions (restraint[].reason). Master doc Sections 3 + 16.
 *
 * Numeric leak guard already ran at the execute() entry — by the time we
 * reach here, restraint_reasons are safe cosmetic strings.
 */
function mergeV5Fields(prefilled, rawArgs) {
  const reasonsByKey = new Map(
    (rawArgs.restraint_reasons || []).map((r) => [r.not_doing, r.reason || ""])
  );
  return {
    version: prefilled.version || 1,
    business_model: prefilled.business_model,
    funnel_taxonomy_id: prefilled.funnel_taxonomy_id,
    playbook_versions: prefilled.playbook_versions,
    source_inputs_snapshot: prefilled.source_inputs_snapshot,
    hypothesis: prefilled.hypothesis,
    test_structure: prefilled.test_structure,
    audience: prefilled.audience,
    branch_points: prefilled.branch_points,
    ownership: prefilled.ownership,
    restraint: (prefilled.restraint || []).map((item) => ({
      ...item,
      reason: reasonsByKey.get(item.not_doing) || item.reason || "",
    })),
  };
}
