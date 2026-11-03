/**
 * budget with action assess: what a result will cost this product, the daily budget
 * that clears Meta's learning phase, and whether the owner's number does.
 *
 * Break-even keys on the advertised unit price, netted of tax the owner confirmed. The
 * projected cost takes the most specific evidence available: a cost the owner reported,
 * then the conversation's economics pin, then this product's own history weighed against
 * the category funnel, then the funnel alone. The funnel shares the plan engine's cache,
 * so chat and the plan quote the same number for the same bucket.
 *
 * The first product-scoped projection is pinned to the conversation so every later
 * surface quotes it. A campaign strategy recorded for the product owns that pin instead,
 * and this tool only reads it.
 */

import { tool } from "ai";
import { z } from "zod";
import { netOfTax } from "@/lib/ads/business/marketProfile";
import { formatMoney } from "@/lib/utils/money";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { buildFunnelProjection } from "@/lib/ads/business/funnelProjection";
import { recommendedLearningDailyCents } from "@/lib/ads/business/mathHelpers";
import { computeBudgetAllocationOptions } from "@/lib/ads/business/budgetAllocationOptions";
import { readEconomicsPin, buildEconomicsPin, persistEconomicsPin } from "@/lib/ads/business/economicsPin";
import { buildMissingInputsRows } from "@/lib/ai/agents/strategist/buildRecommendations";
import { deriveBrandRecognition } from "@/lib/ads/business/deriveBrandRecognition";
import { loadPastLearnings } from "@/lib/ai/agents/strategist/loaders/tier2Loaders";
import { buildPriorKnowledge } from "@/services/analysis/priorKnowledge";
import { projectExpectedResultCost } from "@/lib/ai/agents/strategist/adaptiveStrategist/projectExpectedResultCost";
import { readStrategyRecord } from "@/lib/ads/campaignFlow/strategy/strategyRecord";

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

// Objective → plain-language result noun for the history projection's framing.
const RESULT_NOUN = { SALES: "sale", LEADS: "lead" };

// Learning floor = projected cost per result × 50 events ÷ 7 days, the same rule as the
// plan's budget cascade.
const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;

// Last-resort cost per result when neither the funnel nor industry benchmarks resolve:
// a mid-range across verticals, tagged generic_fallback so the answer is softened and
// the missing-inputs card shows.
const GENERIC_FALLBACK_CPA_CENTS = 3500;

/**
 * The product id the model passed, else the product anchored on the conversation. The
 * pin and the history lookup are scoped by product, so a missing id would otherwise
 * re-derive a fresh projection on every call.
 */
function resolveProductForBudget({ passedId, context }) {
  if (passedId && typeof passedId === "string" && passedId.trim()) return passedId.trim();
  return context?.mentionScope?.activeProductId
    || context?.conversation?.metadata?.active_product_id
    || null;
}

export function createConsultBudgetAssessmentTool(context) {
  const { brandKit, supabase, userId, conversationId, conversation, adCurrency = "USD" } = context;

  return tool({
    description:
      "Compute the projected cost per result and the daily budget that clears Meta's learning phase for the user's product, with the same engine campaign planning uses. " +
      "Also returns break-even, industry benchmarks, and a learning-phase verdict when a budget is passed. " +
      "Call with no budget for benchmark questions ('what's a good ROAS?'). Pass daily_budget_cents to check a daily number ('is $100/day enough?'). " +
      "Pass monthly_budget_cents for a recurring monthly budget ('$2,000/month') or total_budget_cents for a one-time lump sum ('$2,000 to spend'). Either returns budget_allocation: pickable options, each tagged with whether it clears learning. Present them and confirm one. Never divide a monthly or total into a daily yourself. " +
      "Look the product up with read_business with action products first and pass its product_id, product_type, margin_percent, price_cents and aov_cents, so the numbers match campaign planning. Ask the owner which product only when the catalog has several and nothing says which. price_cents drives the cost projection and learning floor, aov_cents drives break-even. " +
      "When history_projection is present, lead with its number and quote funnelProjection only as the category reference. " +
      "Quote daily_recommendation_cents through its _display string, never a number you worked out. Match your confidence to precision: personalized is a recommendation, industry_ballpark is a ballpark from category benchmarks, generic_fallback is a rough starting point. When missing_inputs comes back, a card lists what to fill in, so point to it rather than repeating it. " +
      "For a budget the owner proposed: budget_verdict inadequate or borderline means it falls short of the 50 results a week Meta uses to finish learning at the goal cost, so give the budget that reaches it and what theirs trades. unit_economics loss_making_at_projection means the projected cost sits above break-even, so name the gap the test has to close. delivery_outcome learning_limited_indefinite means it keeps delivering but costs swing more and settle slower. Put their number and these side by side and let them decide.",
    inputSchema: z.object({
      daily_budget_cents: z.number().int().positive().optional()
        .describe("Daily budget in cents. Omit for benchmark questions."),
      total_budget_cents: z.number().int().positive().optional()
        .describe("One-time total budget in cents, a lump sum with no recurrence (200000 = '$2,000 to spend'). Returns budget_allocation. Use monthly_budget_cents when it recurs."),
      monthly_budget_cents: z.number().int().positive().optional()
        .describe("Recurring monthly budget in cents (200000 = '$2,000/month'). Returns budget_allocation. Pass the monthly figure, not a daily you divided out."),
      // No default: a defaulted objective would be pinned as a choice nobody made.
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"])
        .describe("The campaign objective the numbers are priced for. Decide it and record how you know in objective_origin."),
      objective_origin: z.enum(["user_stated", "blot_inferred"])
        .describe("'user_stated' = they named this objective in this conversation. 'blot_inferred' = you picked it from how the business makes money."),
      margin_percent: z.number().min(0).max(100).optional()
        .describe("Profit margin %. From read_business with action products when available."),
      aov_cents: z.number().int().positive().optional()
        .describe("Average order value in cents. The value side, used for break-even. From read_business with action products."),
      price_cents: z.number().int().positive().optional()
        .describe("Advertised unit price in cents. The cost projection and learning floor key on this, because the customer converts against the price in the ad. From read_business with action products."),
      actual_cpa_cents: z.number().int().positive().optional()
        .describe("The user's real cost per sale from their own past or live campaigns, if they reported one (4400 = $44). Anchors the projection and budget floor instead of estimates. Only a number the user reported."),
      product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).optional()
        .describe("From read_business with action products. Enables the funnel projection."),
      product_name: z.string().optional()
        .describe("Product name for context in the projection."),
      product_id: z.string().optional()
        .describe("The product's id from read_business with action products. Lets the tool weigh this product's own past cost per result against the category estimate."),
      audience_role: z.enum(["cold", "retention", "lookalike"]).default("cold")
        .describe("Defaults to cold prospecting."),
      country: z.string().length(2).default("US")
        .describe("ISO-2 country code. Defaults to US."),
    }),
    execute: async ({
      daily_budget_cents,
      total_budget_cents,
      monthly_budget_cents,
      objective,
      objective_origin,
      margin_percent: passedMargin,
      aov_cents: passedAov,
      price_cents: passedPrice,
      product_type: passedType,
      product_name,
      product_id: passedProductId,
      audience_role,
      country,
      actual_cpa_cents,
    }) => {
      try {
        const product_id = resolveProductForBudget({ passedId: passedProductId, context });

        // Money is pre-formatted so the model quotes strings instead of converting cents.
        const formatDollars = (cents) =>
          typeof cents === "number" ? formatMoney(cents, adCurrency, { precision: "whole" }) : null;
        const formatDollarsPrecise = (cents) =>
          typeof cents === "number" ? formatMoney(cents, adCurrency, { precision: "exact" }) : null;

        // Economics the model did not pass come off the product row. Passed values win,
        // since they may carry a correction the owner just typed.
        let margin_percent = passedMargin;
        let aov_cents = passedAov;
        let price_cents = passedPrice;
        let product_type = passedType;
        const needsEconomics = product_id && supabase && userId
          && (price_cents == null || margin_percent == null);
        if (needsEconomics) {
          const { data: prodRow } = await supabase
            .from("products")
            .select("price_cents, margin_percent, aov_cents, customer_value_cents, product_type")
            .eq("id", product_id)
            .eq("user_id", userId)
            .maybeSingle();
          if (prodRow) {
            if (price_cents == null) price_cents = prodRow.price_cents ?? null;
            if (margin_percent == null) margin_percent = prodRow.margin_percent ?? null;
            if (aov_cents == null) aov_cents = prodRow.aov_cents ?? null;
            if (product_type == null) product_type = prodRow.product_type ?? null;
          }
        }

        const industryCategory = brandKit?.industry || null;
        const metaObjective = OBJECTIVE_MAP[objective] || "OUTCOME_SALES";

        // The owner's confirmed tax setting, so break-even here matches the plan's.
        let confirmedTax = null;
        // Brand recognition from Shopify traction, derived the same way as the plan
        // engine so both land on the same funnel cache bucket.
        let brandRecognition = "unknown";
        if (supabase && userId) {
          const { data: bpRow } = await supabase
            .from("business_profiles")
            .select("campaign_defaults")
            .eq("user_id", userId)
            .maybeSingle();
          const cd = bpRow?.campaign_defaults;
          confirmedTax = (cd && typeof cd === "object" && cd.market?.tax) || null;

          const { data: econRow } = await supabase
            .from("business_economics")
            .select("monthly_revenue_cents, monthly_order_count, repeat_purchase_rate_pct")
            .eq("user_id", userId)
            .maybeSingle();
          brandRecognition = deriveBrandRecognition({
            monthlyRevenueCents: econRow?.monthly_revenue_cents ?? null,
            monthlyOrderCount: econRow?.monthly_order_count ?? null,
            repeatRatePct: econRow?.repeat_purchase_rate_pct != null ? Number(econRow.repeat_purchase_rate_pct) : null,
          });
        }

        const userReportedCpaCents = actual_cpa_cents && actual_cpa_cents > 0 ? actual_cpa_cents : null;
        console.info("[blot:diag] budget with action assess: inputs", {
          daily_budget_cents: daily_budget_cents || null,
          objective,
          metaObjective,
          industry: industryCategory,
          product_type: product_type || null,
          aov_cents: aov_cents || null,
          price_cents: price_cents || null,
          margin_percent: margin_percent ?? null,
          audience_role,
          country,
        });

        // Break-even keys on the advertised unit price: a cold buyer buys the product the
        // ad sells, not the store's average basket. AOV stands in only with no price. The
        // plan-side resolver can honor an owner-stated AOV and is authoritative.
        let breakEvenROAS = null;
        let breakEvenCPA = null;
        const grossRevenueCents = price_cents ?? aov_cents ?? null;
        const breakEvenRevenueCents = netOfTax(grossRevenueCents, confirmedTax);
        const taxNetted = Boolean(confirmedTax?.asked && confirmedTax?.inclusive)
          && breakEvenRevenueCents !== grossRevenueCents;
        if (margin_percent && margin_percent > 0) {
          // Meta reports gross (tax-inclusive) revenue, so the ROAS target rises by the
          // tax fraction to represent the same real margin.
          const roasOnNet = 1 / (margin_percent / 100);
          const grossUp = taxNetted && breakEvenRevenueCents > 0
            ? grossRevenueCents / breakEvenRevenueCents
            : 1;
          breakEvenROAS = Math.round(roasOnNet * grossUp * 100) / 100;
          if (breakEvenRevenueCents) {
            breakEvenCPA = Math.round(breakEvenRevenueCents * (margin_percent / 100));
          }
        }

        const benchmarks = lookupIndustryBenchmarks(industryCategory);

        // Category funnel projection. Best-effort: null on thin inputs, a decline, or an
        // error, and industryBenchmarks cover the answer.
        let funnelProjection = null;
        try {
          funnelProjection = await buildFunnelProjection({
            industry: industryCategory,
            productType: product_type,
            productName: product_name,
            priceCents: price_cents,
            aovCents: aov_cents,
            marginPct: margin_percent,
            audienceRole: audience_role,
            country,
            metaObjective,
            brandRecognition,
          });
        } catch (err) {
          console.warn("[budget with action assess] funnel projection failed, using industry benchmarks:", err.message);
        }

        // This product's own past cost per result weighed against the category funnel,
        // the same reasoning the plan uses. Kept only when it leaned on history, since a
        // pure category passthrough is already funnelProjection.
        let historyProjection = null;
        if (supabase && userId && product_id) {
          try {
            const rows = await loadPastLearnings({ supabase, userId, productId: product_id });
            const priorKnowledge = buildPriorKnowledge(rows, { objective: metaObjective, productId: product_id });
            const research = funnelProjection?.range
              ? {
                  low: funnelProjection.range.low,
                  mid: funnelProjection.range.mid,
                  high: funnelProjection.range.high,
                  confidence: funnelProjection.confidence,
                  source: funnelProjection.sources?.cvr?.[0]?.name || "Meta category benchmarks",
                }
              : null;
            const hp = await projectExpectedResultCost({
              objective: metaObjective,
              resultNoun: RESULT_NOUN[objective] || "result",
              priorKnowledge,
              research,
              breakEvenCpaCents: breakEvenCPA || 0,
              productName: product_name || "this product",
            });
            if (hp && hp.weighted_toward !== "category_research") historyProjection = hp;
          } catch (err) {
            console.warn("[budget with action assess] history projection failed:", err.message);
          }
        }

        // One committed cost per result for the conversation. Precedence: the owner's
        // reported number, then the pin, then product history, then the category funnel.
        let effectiveProjectedCpaCents =
          userReportedCpaCents ?? historyProjection?.cents ?? funnelProjection?.projected_cpa_cents ?? null;
        let effectiveProjectionSource =
          userReportedCpaCents ? "user_reported"
          : historyProjection?.cents ? "product_history"
          : funnelProjection ? "category_funnel" : null;
        let effectiveProjectionConfidence =
          userReportedCpaCents ? "moderate"
          : (historyProjection?.confidence ?? funnelProjection?.confidence ?? null);
        // The funnel carries a real range; point sources get a ±20% band so the pin
        // always stores a complete range.
        let effectiveRange = null;
        if (effectiveProjectedCpaCents != null) {
          effectiveRange = (effectiveProjectionSource === "category_funnel" && funnelProjection?.range)
            ? { ...funnelProjection.range }
            : {
                low: Math.round(effectiveProjectedCpaCents * 0.8),
                mid: effectiveProjectedCpaCents,
                high: Math.round(effectiveProjectedCpaCents * 1.2),
              };
        }

        const existingPin = readEconomicsPin(conversation, { productId: product_id, objective });
        const strategyOwnsPin = Boolean(product_id && readStrategyRecord(conversation, { productId: product_id }));
        if (existingPin && !userReportedCpaCents) {
          // A reported cost is the only signal that overrides the pin.
          effectiveProjectedCpaCents = existingPin.projected_cpa_range_cents.mid;
          effectiveRange = existingPin.projected_cpa_range_cents;
          effectiveProjectionSource = existingPin.projected_source || effectiveProjectionSource;
          effectiveProjectionConfidence = existingPin.projected_confidence || effectiveProjectionConfidence;
        } else if (product_id && effectiveProjectedCpaCents != null && !strategyOwnsPin) {
          await persistEconomicsPin({
            supabase,
            conversationId,
            userId,
            pin: buildEconomicsPin({
              productId: product_id,
              objective,
              objectiveOrigin: objective_origin,
              projectedCpaCents: effectiveProjectedCpaCents,
              projectedRangeCents: effectiveRange,
              projectedSource: effectiveProjectionSource,
              projectedConfidence: effectiveProjectionConfidence,
              engine: "chat",
              pinnedAtIso: new Date().toISOString(),
            }),
          });
        }

        // Viability runs on the committed cost per result so its learning floor matches
        // the headline recommendation.
        let viability = null;
        if (daily_budget_cents) {
          const result = learningPhaseViabilityCheck({
            dailyBudgetCents: daily_budget_cents,
            targetCpaCents: breakEvenCPA,
            adSetCount: 1,
            metaObjective,
            industryCategory,
            brandKit,
            forcedEffectiveCpaCents: effectiveProjectedCpaCents,
          });
          viability = {
            learningPhaseRisk: result.learningPhaseRisk,
            deliveryOutcome: result.deliveryOutcome,
            projectedWeeklyConversions: result.projectedWeeklyConversions,
            warning: result.warning,
            remedies: result.remedies,
            recommendedBudgetCents: result.recommendedBudgetCents,
            recommendedObjective: result.recommendedObjective,
            cpaSource: result.cpaSource,
          };
        }

        // A daily recommendation is always returned. `precision` says how it was sourced
        // so the narration matches its confidence; only the benchmark and generic tiers
        // list the inputs that would sharpen it.
        let dailyRecommendationCents = null;
        let precision = null;
        const missingInputs = [];

        if (effectiveProjectedCpaCents != null) {
          dailyRecommendationCents = recommendedLearningDailyCents(effectiveProjectedCpaCents, LEARNING_EVENTS);
          precision =
            effectiveProjectionSource === "user_reported" ? "user_reported"
            : effectiveProjectionSource === "product_history" ? "personalized_history"
            : "personalized";
        } else if (benchmarks?.cpa_cents) {
          dailyRecommendationCents = recommendedLearningDailyCents(benchmarks.cpa_cents, LEARNING_EVENTS);
          precision = "industry_ballpark";
        } else {
          dailyRecommendationCents = recommendedLearningDailyCents(GENERIC_FALLBACK_CPA_CENTS, LEARNING_EVENTS);
          precision = "generic_fallback";
        }

        if (precision === "industry_ballpark" || precision === "generic_fallback") {
          if (!industryCategory) missingInputs.push({ key: "industry" });
          if (!product_type) missingInputs.push({ key: "product_type" });
          if (!breakEvenRevenueCents) missingInputs.push({ key: "product_price" });
          if (!aov_cents) missingInputs.push({ key: "product_aov" });
          if (!margin_percent) missingInputs.push({ key: "product_margin" });
        }

        const recommendationsPayload = missingInputs.length
          ? { soft: buildMissingInputsRows(missingInputs) }
          : null;

        // Two independent verdicts: the owner's daily against the learning floor, and the
        // projected cost against break-even. A budget can be big enough and still lose
        // money per result, so both are returned.
        let budget_verdict = null;
        let budget_verdict_ratio = null;
        if (daily_budget_cents && dailyRecommendationCents) {
          budget_verdict_ratio =
            Math.round((daily_budget_cents / dailyRecommendationCents) * 100) / 100;
          budget_verdict =
            budget_verdict_ratio >= 0.8
              ? "adequate"
              : budget_verdict_ratio >= 0.3
                ? "borderline"
                : "inadequate";
        }
        let unit_economics = null;
        if (effectiveProjectedCpaCents && breakEvenCPA) {
          unit_economics =
            effectiveProjectedCpaCents <= breakEvenCPA
              ? "profitable_at_projection"
              : "loss_making_at_projection";
        }

        console.info("[blot:diag] budget with action assess: output", {
          precision,
          daily_recommendation_cents: dailyRecommendationCents,
          daily_recommendation_dollars: Math.round(dailyRecommendationCents / 100),
          funnel_projection_used: Boolean(funnelProjection),
          industry_benchmarks_used: !funnelProjection && Boolean(benchmarks?.cpa_cents),
          missing_inputs: missingInputs.map((m) => m.key),
          recommendations_card_soft_rows: recommendationsPayload?.soft?.length || 0,
          budget_verdict,
          budget_verdict_ratio,
          unit_economics,
          delivery_outcome: viability?.deliveryOutcome || null,
        });

        const daily_recommendation_display = formatDollars(dailyRecommendationCents);
        const projected_cpa_display = effectiveProjectedCpaCents != null
          ? formatDollars(effectiveProjectedCpaCents)
          : null;
        const projected_cpa_range_display = effectiveRange
          ? `${formatDollars(effectiveRange.low)}–${formatDollars(effectiveRange.high)}`
          : null;
        const break_even_cpa_display = breakEvenCPA ? formatDollarsPrecise(breakEvenCPA) : null;
        // Explains why the ceiling sits below price × margin.
        const tax_note = taxNetted
          ? `Prices include ${confirmedTax.rate_pct}% tax, so break-even is computed on `
            + `${formatDollarsPrecise(breakEvenRevenueCents)} net, not the `
            + `${formatDollarsPrecise(grossRevenueCents)} shelf price. Say so when you quote the ceiling.`
          : null;

        // The derivation of the daily figure, built from computed numbers so the model
        // never restates the arithmetic itself.
        const recommended_daily_basis = (dailyRecommendationCents > 0 && effectiveProjectedCpaCents > 0)
          ? `${daily_recommendation_display}/day is ${LEARNING_EVENTS} results a week, what Meta needs `
            + `to finish learning, at ${projected_cpa_display} each, spread over ${LEARNING_DAYS} days. `
            + "Show this arithmetic when you quote the figure so they can correct the cost per result if theirs is different."
          : null;

        // A monthly or one-time envelope becomes pickable options tied to the learning
        // floor rather than a naive division. Monthly wins when both are set.
        let budget_allocation = null;
        const allocation = computeBudgetAllocationOptions({
          envelopeCents: monthly_budget_cents ?? total_budget_cents ?? null,
          period: monthly_budget_cents ? "monthly" : "total",
          floorDailyCents: dailyRecommendationCents,
          learningDays: LEARNING_DAYS,
        });
        if (allocation) {
          budget_allocation = {
            period: allocation.period,
            envelope_cents: allocation.envelope_cents,
            envelope_display: formatDollars(allocation.envelope_cents),
            floor_daily_cents: allocation.floor_daily_cents,
            floor_daily_display: formatDollars(allocation.floor_daily_cents),
            even_daily_cents: allocation.even_daily_cents,
            even_daily_display: formatDollars(allocation.even_daily_cents),
            even_clears_learning: allocation.even_clears_learning,
            days_at_floor: allocation.days_at_floor,
            clears_learning_at_floor: allocation.clears_learning_at_floor,
            total_to_clear_learning_cents: allocation.total_to_clear_learning_cents,
            total_to_clear_learning_display: formatDollars(allocation.total_to_clear_learning_cents),
            monthly_to_sustain_floor_cents: allocation.monthly_to_sustain_floor_cents,
            monthly_to_sustain_floor_display: formatDollars(allocation.monthly_to_sustain_floor_cents),
            recommended_key: allocation.recommended_key,
            options: allocation.options.map((o) => ({
              ...o,
              daily_display: formatDollars(o.daily_cents),
              total_display: formatDollars(o.total_cents),
            })),
          };
        }

        return JSON.stringify({
          daily_recommendation_cents: dailyRecommendationCents,
          daily_recommendation_display,
          recommended_daily_basis,
          // The recommendation is one figure; the low/range keys mirror it for callers
          // that read the older range shape.
          recommended_daily_low_cents: dailyRecommendationCents,
          recommended_daily_range_display: daily_recommendation_display,
          precision,
          ...(budget_allocation && { budget_allocation }),
          ...(userReportedCpaCents && {
            projection_anchor: "user_reported_cpa",
            user_reported_cpa_cents: userReportedCpaCents,
            user_reported_cpa_display: formatDollars(userReportedCpaCents),
          }),
          ...(budget_verdict && {
            budget_verdict,
            budget_verdict_ratio,
          }),
          ...(unit_economics && { unit_economics }),
          ...(viability?.deliveryOutcome && { delivery_outcome: viability.deliveryOutcome }),
          ...(missingInputs.length && { missing_inputs: missingInputs }),
          ...(recommendationsPayload && { recommendations_payload: recommendationsPayload }),
          ...(funnelProjection && {
            funnelProjection,
            ...(projected_cpa_display && { projected_cpa_display }),
            ...(projected_cpa_range_display && { projected_cpa_range_display }),
          }),
          ...(historyProjection && {
            history_projection: {
              expected_cost_per_result_cents: historyProjection.cents,
              expected_cost_per_result_display: formatDollars(historyProjection.cents),
              confidence: historyProjection.confidence,
              source: historyProjection.source,
              rationale: historyProjection.rationale,
              weighted_toward: historyProjection.weighted_toward,
            },
            // A reported cost, labeled above, still wins.
            ...(!userReportedCpaCents && { projection_anchor: "product_history" }),
          }),
          ...(viability && { viability }),
          breakEvenROAS,
          breakEvenCPA,
          ...(break_even_cpa_display && { break_even_cpa_display }),
          ...(tax_note && { tax_note }),
          industryBenchmarks: benchmarks
            ? {
                cpc_cents: benchmarks.cpc_cents, cpm_low_cents: benchmarks.cpm_low_cents,
                cpm_high_cents: benchmarks.cpm_high_cents, cpa_cents: benchmarks.cpa_cents,
                cpl_cents: benchmarks.cpl_cents, ctr_pct: benchmarks.ctr_pct,
                conversion_rate_pct: benchmarks.conversion_rate_pct, avg_roas: benchmarks.avg_roas,
              }
            : null,
          industry: industryCategory || "unknown",
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Budget assessment failed" });
      }
    },
  });
}
