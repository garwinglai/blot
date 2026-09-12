/**
 * consult_budget_assessment — read-only tool for CONVERSE mode.
 *
 * Two layers of output:
 *
 *   1. funnelProjection (NEW, preferred) — calls the same funnelEstimator as
 *      the strategist's Path B Layer 3 cascade. Shares the global 7d cache
 *      (funnel_estimate_cache), so a budget question in chat and a campaign
 *      creation flow that hit the same canonical bucket return identical
 *      numbers, and the second call is a cache hit regardless of which
 *      surface fired first. Requires industry + product_type + (aov OR
 *      price). Defaults audience_role=cold, country=US — same defaults the
 *      strategist uses pre-intake.
 *
 *   2. industryBenchmarks + breakEvenROAS + viability (EXISTING) — kept for
 *      compatibility and as the fallback when the funnel inputs aren't
 *      available or the estimator declines. The LLM is instructed to prefer
 *      funnelProjection when present.
 *
 * Pure compute — no DB writes. funnelEstimator does its own cache reads/
 * writes against the funnel_estimate_cache table.
 */

import { tool } from "ai";
import { netOfTax } from "@/lib/ads/business/marketProfile";
import { formatMoney } from "@/lib/utils/money";
import { z } from "zod";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { projectCpaRangeFromFunnel, recommendedLearningDailyCents } from "@/lib/ads/business/mathHelpers";
import { computeBudgetAllocationOptions } from "@/lib/ads/business/budgetAllocationOptions";
import { readEconomicsPin, buildEconomicsPin, persistEconomicsPin } from "@/lib/ads/business/economicsPin";
import { normalizeProductType } from "@/constants/productTypes";
import { buildMissingInputsRows } from "@/lib/ai/agents/strategist/buildRecommendations";
import { deriveBrandRecognition } from "@/lib/ads/business/deriveBrandRecognition";
import { enrichSourcesWithUrls } from "@/lib/ads/business/benchmarkSourceUrls";
import { loadPastLearnings } from "@/lib/ai/agents/strategist/loaders/tier2Loaders";
import { buildPriorKnowledge } from "@/services/analysis/priorKnowledge";
import { projectExpectedResultCost } from "@/lib/ai/agents/strategist/adaptiveStrategist/projectExpectedResultCost";
import { persistStrategyFields } from "@/lib/ads/strategy/persistStrategy";
import { readStrategyWithLegacy } from "@/lib/ads/strategy/legacyStrategy";
import { fieldStatus, fieldValue } from "@/lib/ads/strategy/readStrategy";
import {
  ownerWords, ownerReallySaid, ownerAnsweredAQuestion, lastUserText,
} from "@/lib/ai/agents/blot/simple/ownerQuote";
import {
  STATUS as STRATEGY_STATUS,
  normalizeObjective,
  SOURCE as STRATEGY_SOURCE,
  normalizeEconomics,
} from "@/lib/ads/strategy/strategyShape";

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

// Objective → plain-language result noun for the history projection's framing.
const RESULT_NOUN = { SALES: "sale", LEADS: "lead" };

// Mirror strategist Path B (computeBudgetRecommendation): learning floor =
// projected_cpa × 50 events / 7 days. Keeping the constants here rather than
// importing from computeBudgetRecommendation.js because that file does heavy
// loader imports we don't need on the chat path.
const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;

// Last-resort CPA when neither funnel projection nor industry benchmarks
// resolve — a mid-range across all verticals so the user still gets a number
// they can react to. Paired with a generic_fallback precision label so the
// LLM knows to soften the narration and the missing-inputs card surfaces.
const GENERIC_FALLBACK_CPA_CENTS = 3500;


/**
 * How firmly the objective this tool was handed should be recorded.
 *
 * ## ⚠️ WHO THOUGHT OF IT AND WHETHER THEY AGREED ARE DIFFERENT FACTS
 *
 * `objective_origin` answers only the first, and the two came apart live on 2026-09-12:
 * Blot recommended Leads, the owner replied "leads sounds right", and the tool was
 * honestly told `blot_inferred` — because Blot DID infer it. So the objective was
 * recorded as a PROPOSAL, `wasAgreed` read false, the goal rung stayed open, and the very
 * next message asked them to pick an objective again. They had just picked one.
 *
 * Three standings, and the middle one used to be unreachable:
 *   they named it            → SETTLED / owner_stated
 *   they agreed to your pick → SETTLED / owner_agreed
 *   nobody has answered yet  → PROPOSED / blot_proposed
 *
 * ⚠️ THE QUOTE IS CHECKED AGAINST THE TRANSCRIPT. An unverifiable one falls back to a
 * proposal rather than closing a rung on words nobody said — without that the model can
 * settle any beat by asserting an agreement that never happened.
 *
 * Exported for its own test: the path that reaches it runs the whole projection engine.
 */
export function objectiveStanding({ objectiveOrigin, ownerSaid, transcript }) {
  const stated = objectiveOrigin === "user_stated";
  if (stated) {
    return { status: STRATEGY_STATUS.SETTLED, source: STRATEGY_SOURCE.OWNER_STATED, ownerSaid: null };
  }

  const quoted = typeof ownerSaid === "string"
    && ownerSaid.trim().length > 0
    && ownerReallySaid(ownerWords(transcript), ownerSaid);
  if (quoted) {
    return { status: STRATEGY_STATUS.SETTLED, source: STRATEGY_SOURCE.OWNER_AGREED, ownerSaid };
  }

  /**
   * ## ⚠️ THE QUOTE IS PREFERRED, NOT REQUIRED, BECAUSE ASKING FOR IT DID NOT WORK
   *
   * Adding `objective_owner_said` was the obvious fix and it failed on the very next
   * dogfood: Blot recommended Leads, the owner answered "leads sounds right", and the
   * parameter was simply not passed. This is the same lesson as
   * [[project_recorders_ride_on_visible_tools]] one level down — a field the model has to
   * remember is a field the model will forget, and no amount of instruction has moved it.
   *
   * So the fallback is DERIVED FROM THE TRANSCRIPT. `ownerAnsweredAQuestion` is true only
   * when Blot's previous message ended in a question and the owner replied with content,
   * which is exactly the shape of this rung: Blot recommends an objective, asks them to
   * confirm or name another, and they reply. `confirm_campaign_diagnosis` already reasons
   * this way for the same reason — answering the question IS engaging with it.
   *
   * ⚠️ ONLY SAFE BECAUSE THE CALLER CHECKS THE FIELD IS UNSET. The beat machine guarantees
   * one open decision at a time, so an unset objective plus an answered question means the
   * question they answered was this one. With the field already written this branch never
   * runs, so a later "yes" about geo or pictures can never reach back and re-attribute it.
   */
  if (ownerAnsweredAQuestion(transcript)) {
    return {
      status: STRATEGY_STATUS.SETTLED,
      source: STRATEGY_SOURCE.OWNER_AGREED,
      ownerSaid: lastUserText(transcript),
    };
  }

  return { status: STRATEGY_STATUS.PROPOSED, source: STRATEGY_SOURCE.BLOT_PROPOSED, ownerSaid: null };
}

async function buildFunnelProjection({
  industry,
  productType,
  productName,
  priceCents,
  aovCents,
  marginPct,
  audienceRole,
  country,
  metaObjective,
  pixelEventCount,
  brandRecognition,
}) {
  if (!industry || !productType) return null;
  const normalizedType = normalizeProductType(productType);
  if (!normalizedType) return null;
  if (!priceCents && !aovCents) return null;

  const estimate = await funnelEstimator({
    product: {
      industry,
      type: normalizedType,
      name: productName || null,
      price_cents: priceCents ?? null,
      // Funnel/CVR keys on the ADVERTISED PRICE (what the customer evaluates),
      // not AOV — a $35 product with a $105 basket still converts like a $35
      // product. Keeping this on AOV inflated the projected CPA + learning
      // floor. AOV stays on the VALUE side (break-even, below).
      aov_cents: priceCents ?? aovCents ?? null,
      margin_pct: marginPct ?? null,
      landing_url: null,
    },
    intent: {
      planned_audience_role: audienceRole,
      planned_geo: { countries: [country], regions: [], radius_miles: null },
      planned_optimization_event: metaObjective === "OUTCOME_SALES" ? "PURCHASE" : null,
      current_iso_date: new Date().toISOString().slice(0, 10),
      planned_daily_budget_cents: null,
    },
    brand: {
      recognition_signal: brandRecognition,
      // Stub fields — same semantics as strategist's buildFunnelEstimatorContext.
      // Cache buckets "unknown" separately so chat-mode entries don't collide
      // with strategist-mode entries that have real signals.
      domain_age_days: "unknown",
      has_social_presence: "unknown",
    },
    customer: {},
    pixel: {
      event_count_lifetime: pixelEventCount ?? null,
      days_since_last_event: null,
    },
  });

  if (!estimate || estimate.declined) return null;
  if (!estimate.cpm_cents || !estimate.ctr_pct || !estimate.cvr_pct) return null;

  const range = projectCpaRangeFromFunnel({
    cpmLowCents: estimate.cpm_cents.low,
    cpmHighCents: estimate.cpm_cents.high,
    ctrPct: estimate.ctr_pct.mid,
    cvrPct: estimate.cvr_pct.mid,
  });
  if (!range) return null;

  // Budget sizing uses the MIDPOINT of the CPA range — the expected cost per
  // sale — matching the plan cascade's midpoint policy so chat and the plan
  // size the learning floor off the same number. The high end still rides in
  // `range` so Blot can surface the expensive-auction case, but it no longer
  // silently inflates the recommended budget. Shared helper = same $5 rounding
  // as the cascade, so identical CPA → identical daily on both surfaces.
  const projectedCpaCents = range.mid;
  const recommendedDailyCents = recommendedLearningDailyCents(projectedCpaCents, LEARNING_EVENTS);

  // Confidence = lowest per-metric confidence (chain only as strong as weakest link).
  const order = { high: 3, moderate: 2, low: 1 };
  const confidences = [
    estimate.cpm_cents.confidence,
    estimate.ctr_pct.confidence,
    estimate.cvr_pct.confidence,
  ];
  const confidence = confidences.reduce(
    (acc, c) => ((order[c] || 0) < (order[acc] || 0) ? c : acc),
    "high",
  );

  // Enrich sources with canonical URLs from the allow-list. Only publishers
  // we recognize get a url; everything else returns name-only. Lets the LLM
  // cite as markdown links (per voice.js source-citation rule) without ever
  // fabricating a URL.
  return {
    projected_cpa_cents: projectedCpaCents,
    recommended_daily_cents: recommendedDailyCents,
    range,
    confidence,
    sources: {
      cpm: enrichSourcesWithUrls(estimate.cpm_cents.sources),
      ctr: enrichSourcesWithUrls(estimate.ctr_pct.sources),
      cvr: enrichSourcesWithUrls(estimate.cvr_pct.sources),
    },
    reasoning: estimate.reasoning,
    caveats: estimate.caveats,
    cache_source: estimate.source, // "cache" | "ai"
    inputs_used: {
      industry, product_type: normalizedType, audience_role: audienceRole, country,
    },
  };
}

/**
 * ⚠️ THE PRODUCT IS RESOLVED SERVER-SIDE, NOT RETYPED BY THE MODEL.
 *
 * `product_id` is an optional parameter and the tool description asks the model to chain
 * consult_product_catalog first and pass price, margin and the id back. When it does not
 * — and on a bare "go ahead and build it" it frequently does not — two things break at
 * once and they look like different bugs:
 *
 *   1. The economics fall back to category benchmarks, so the tool reports that the
 *      product is missing its price and margin. Live 2026-09-11: it told the owner
 *      exactly that about a product carrying $59 and 75% since August, and the owner
 *      replied "you cant see my price and margin from yproduct?".
 *   2. readEconomicsPin is scoped BY PRODUCT, so with no id it matches nothing and a
 *      fresh projection is derived on every single call. That is why one conversation
 *      quoted $395/day, then $740/day, then $170/day, and a cost per sale of $103, then
 *      $132, then $103, then $69.
 *
 * This is the failure class this codebase has already removed twice by resolving
 * server-side instead — resolveCreativeSeedImages and collectReferenceImageUrls both
 * exist because making a model retype an opaque id is not a contract you can rely on.
 * The id the model passes is a HINT; the product anchored on the conversation is a fact.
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
      "Compute a real CPA + daily-budget projection for the user's product (same engine the strategist uses when planning a campaign). " +
      "Also returns industry benchmarks, break-even metrics, and optional learning phase viability. " +
      "Call with no budget for benchmark-only questions ('what's a good ROAS?'). " +
      "Call with daily_budget_cents for adequacy questions ('is $100/day enough?'). " +
      "Call with monthly_budget_cents when the user gives a RECURRING monthly budget ('I have $2,000/month'), or total_budget_cents for a ONE-TIME lump sum ('I have $2,000 to spend'). Either returns budget_allocation: concrete pickable options (spread evenly, concentrate at the learning floor, or raise the budget) each tagged with whether it clears Meta's ~7-day learning phase — present them and confirm one with the user. Never pre-divide a monthly by 30 or a total by an assumed duration yourself; pass it here and reason from the options. " +
      "For a personalized projection that matches campaign planning, chain consult_product_catalog first and pass product_type + margin_percent + BOTH price_cents AND aov_cents + product_id. price_cents drives the cost projection + learning floor (the customer converts against the advertised price); aov_cents drives break-even. Always pass price_cents — omitting it makes the floor wrong. " +
      "When product_id is passed and this product has run before, the tool returns history_projection: this product's OWN cost per sale/lead weighed against the category estimate (same reasoning the plan uses). If history_projection is present, LEAD WITH ITS number and quote funnelProjection only as the category reference — the product's own recent, clean results beat a category average.",
    inputSchema: z.object({
      daily_budget_cents: z.number().int().positive().optional()
        .describe("Daily budget in cents. Omit for benchmark-only questions. Provide for budget adequacy checks."),
      total_budget_cents: z.number().int().positive().optional()
        .describe("The user's ONE-TIME TOTAL budget in cents when they give a lump sum with no recurrence (e.g. 200000 = '$2,000 to spend'). Returns budget_allocation: concrete pickable options (concentrate at the learning floor vs raise the budget) each tagged with whether it clears Meta's ~7-day learning phase. Use monthly_budget_cents instead when the budget recurs each month."),
      monthly_budget_cents: z.number().int().positive().optional()
        .describe("The user's RECURRING MONTHLY budget in cents (e.g. 200000 = '$2,000/month'). Returns budget_allocation: concrete pickable options — spread evenly if the natural daily clears the learning floor, otherwise the real tradeoff (concentrate to exit learning and get a clean read, spread thin and stay learning-limited, or raise the budget to sustain the floor all month). NEVER pre-divide a monthly by 30 yourself; pass it here and present the options."),
      /**
       * ⚠️ OPTIONAL, BUT STILL NEVER DEFAULTED — the two are different things and the
       * distinction is the whole design of this field.
       *
       * It used to be `.default("SALES")`, so every conversation where the objective
       * never came up still committed one to `economics_pin.objective`: a zod default
       * nobody chose, nobody saw, and the diagnosis then read back as a decision. Then it
       * was required, which forced the pick to be an actual pick — right, but it made the
       * order circular. The budget rung comes FIRST, because the owner's daily number
       * decides which objectives are even viable, and nothing could store that number
       * before an objective existed. Live 2026-09-12 the owner typed "$50/day" at
       * 00:31:18, nothing recorded it, and four turns later Blot asked what amount they
       * were comfortable spending per day. They had already answered.
       *
       * So omitted is now a real answer meaning "no objective yet": record the number,
       * price NOTHING, and say so. It is never silently filled in. See the early return
       * in execute.
       */
      objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).optional()
        .describe("Campaign objective. OMIT IT at the budget beat, when the user has named a daily number but no objective is settled yet — the tool then records the budget and prices nothing, because every figure it would produce is computed FOR an objective. Pass it once the goal is decided, with objective_origin."),
      objective_origin: z.enum(["user_stated", "blot_inferred"]).optional()
        .describe("Required whenever objective is passed. 'user_stated' = they named this objective in this conversation. 'blot_inferred' = you picked it from how the business makes money. Be honest: this rides on the economics pin and the diagnosis states it back to them for correction."),
      /**
       * ## ⚠️ WHO THOUGHT OF IT AND WHETHER THEY AGREED ARE DIFFERENT FACTS
       *
       * `objective_origin` answers the first. It has no way to say the second, and the
       * two came apart live on 2026-09-12: Blot recommended Leads, the owner replied
       * "leads sounds right", and the tool was honestly told `blot_inferred` — because
       * Blot DID infer it. So the objective was recorded as a PROPOSAL, `wasAgreed` read
       * false, the goal rung stayed open, and the very next message asked them to pick an
       * objective again. They had just picked one.
       *
       * ⚠️ QUOTE-GATED, LIKE EVERY OTHER APPROVAL ON THIS PATH. Checked against what the
       * owner really typed, so the model cannot close the rung by asserting an agreement
       * that never happened.
       */
      objective_owner_said: z.string().optional()
        .describe("If the USER has agreed to this objective — including a short 'yes' or 'leads sounds right' answering your recommendation — their words VERBATIM. Checked against the transcript, so omit rather than approximate. THIS IS WHAT CLOSES THE GOAL BEAT: without it the objective stays a proposal and you will be asked to recommend one all over again."),
      margin_percent: z.number().min(0).max(100).optional()
        .describe("Profit margin %. Get from consult_product_catalog if available."),
      aov_cents: z.number().int().positive().optional()
        .describe("Average order value in cents — the VALUE side, used for break-even / bidding headroom. Get from consult_product_catalog."),
      price_cents: z.number().int().positive().optional()
        .describe("Advertised unit price in cents — the ACQUISITION side. The cost-per-sale projection and learning floor key on THIS, because the customer converts against the price they see in the ad. ALWAYS pass it from consult_product_catalog; omitting it makes the floor too high."),
      actual_cpa_cents: z.number().int().positive().optional()
        .describe("The user's REAL cost per sale from their OWN past/live campaigns, if they reported one (e.g. 4400 = $44). When provided, the projected CPA and daily budget floor anchor to THIS number instead of category estimates — matching exactly how the plan is built. Only pass a number the user actually reported, never an estimate."),
      product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).optional()
        .describe("Product type enum. Pass from consult_product_catalog. Enables the funnel projection."),
      product_name: z.string().optional()
        .describe("Product name for context in the projection. Optional."),
      product_id: z.string().optional()
        .describe("The product's id from consult_product_catalog. Pass it whenever you have it — it lets the tool pull this product's OWN past cost per sale/lead and weigh it against the category estimate, exactly like the plan does. Without it the projection falls back to category benchmarks only."),
      audience_role: z.enum(["cold", "retention", "lookalike"]).default("cold")
        .describe("Defaults to cold prospecting — matches the strategist's default for unqualified budget questions."),
      country: z.string().length(2).default("US")
        .describe("ISO-2 country code. Defaults to US."),
    }),
    execute: async ({
      daily_budget_cents,
      total_budget_cents,
      monthly_budget_cents,
      objective,
      objective_origin,
      objective_owner_said,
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
        // See resolveProductForBudget: the anchored product is a fact, the passed id a hint.
        const product_id = resolveProductForBudget({ passedId: passedProductId, context });

        /**
         * Pre-format every dollar value the LLM might quote, so it never has to divide
         * cents itself. The recurring "$168/day for a $1,684/day recommendation" bug came
         * from the LLM mis-converting cents on this exact tool — the *_display strings
         * close the same gap we already closed in consult_product_catalog.
         *
         * ⚠️ DECLARED AT THE TOP OF execute, NOT BESIDE THE PROJECTION THAT USES IT MOST.
         * These are `const`, so every path above the declaration sits in its temporal dead
         * zone and dies on "Cannot access 'formatDollars' before initialization" — caught
         * by a test the day the budget-beat early return started quoting a number several
         * hundred lines above where these used to live.
         */
        const formatDollars = (cents) =>
          typeof cents === "number" ? formatMoney(cents, adCurrency, { precision: "whole" }) : null;
        const formatDollarsPrecise = (cents) =>
          typeof cents === "number" ? formatMoney(cents, adCurrency, { precision: "exact" }) : null;

        /**
         * ## ⚠️ THE BUDGET BEAT: RECORD THE NUMBER, PRICE NOTHING
         *
         * Every figure below this point is computed FOR an objective — break-even against
         * a purchase or a lead, the learning floor at fifty of THAT event a week, a cost
         * per THAT result. So with no objective there is nothing honest to compute, and
         * the tool's whole job is to make sure the owner's number survives the turn.
         *
         * ⚠️ THAT IT DID NOT SURVIVE IS THE BUG THIS EXISTS FOR. Live 2026-09-12 the owner
         * typed "$50/day" and nothing on the planning path could store it: the budget
         * field is written here, and here required an objective. Four turns later Blot
         * asked what they were comfortable spending per day. They had already said.
         */
        if (!objective) {
          if (!(daily_budget_cents > 0)) {
            return JSON.stringify({
              error: "nothing_to_record",
              say: "No objective and no daily number, so there is nothing here to work with. Ask what they are spending a day.",
            });
          }
          /**
           * ⚠️ THE WRITE IS THE POINT, SO IT IS REPORTED HONESTLY.
           *
           * The strategy document is keyed to a product and refuses a write without one
           * ("no_product"), and the whole reason to call this with no objective is to get
           * the owner's number onto that document. So a `budget_recorded: true` that no
           * write backs would be the precise lie this rung exists to stop — Blot would
           * say the number was on the record, the rung would stay open on the next turn,
           * and the owner would be asked for it again.
           *
           * The ladder puts the product rung ahead of this one, so in practice there is
           * always a product here. Reporting what happened rather than what was intended
           * is what keeps that true if the ladder ever changes.
           */
          const saved = product_id
            ? await persistStrategyFields({
              supabase, userId, conversationId, conversation,
              productId: product_id,
              patches: [{
                name: "budget",
                value: { daily_cents: daily_budget_cents, currency: adCurrency || "USD" },
                status: STRATEGY_STATUS.SETTLED,
                source: STRATEGY_SOURCE.OWNER_STATED,
              }],
            }).catch(() => null)
            : null;
          const recorded = Boolean(saved?.persisted);
          return JSON.stringify({
            budget_recorded: recorded,
            daily_budget_cents,
            daily_budget_display: formatDollars(daily_budget_cents),
            next: recorded
              ? "Their number is on the record and nothing has been priced, which is correct — every figure "
                + "this tool produces is computed FOR an objective. Now decide the objective and SIZE IT TO "
                + "THIS NUMBER: say plainly when the budget rules one out rather than recommending it and "
                + "warning about it afterwards. Call set_campaign_goal when they settle it, then call this "
                + "again WITH the objective to get the real numbers."
              : "The number could NOT be saved, so nothing is on the record and you must not say it is. "
                + "Carry it in what you say this turn, decide the objective sized to it, and pass the same "
                + "daily_budget_cents again WITH the objective — that call is what makes it stick.",
          });
        }

        /**
         * ⚠️ AND THE ECONOMICS COME OFF THE ROW WHEN THE MODEL DID NOT CARRY THEM.
         * Resolving the id alone fixes the pin but still leaves the projection running on
         * category benchmarks, which is the half the owner actually sees ("the product is
         * missing its price and margin"). One indexed read, only when something is absent.
         *
         * Anything the model DID pass wins: it may be relaying a correction the owner just
         * typed, which is newer than the row.
         */
        let margin_percent = passedMargin;
        let aov_cents = passedAov;
        let price_cents = passedPrice;
        let product_type = passedType;
        const needsEconomics = product_id && supabase && userId
          && (price_cents == null || margin_percent == null);
        if (needsEconomics) {
          const { data: prodRow } = await supabase
            .from("products")
            .select("price_cents, margin_percent, aov_cents, product_type")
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

        // Brand recognition from Shopify traction — derived the SAME way the plan
        // engine does (deriveBrandRecognition) so chat and the plan card land on
        // the same funnel cache bucket and quote the same cost. Read-only, one
        // query; falls back to "unknown" (the prior behavior) on any miss.
        let brandRecognition = "unknown";
        // ⚠️ THE TAX SETTING HAS TO REACH THIS TOOL OR IT CONTRADICTS BLOT. The
        // [MARKET] block gets Blot to ask whether prices include VAT, and the
        // strategist's effectiveAov nets it — but this chat tool computed
        // break-even off the raw price, so the same €49 product produced €39.20
        // here and €32.94 in the plan. Two different ceilings for one product is
        // worse than never having asked.
        let confirmedTax = null;
        if (supabase && userId) {
          const { data: bpRow } = await supabase
            .from("business_profiles")
            .select("campaign_defaults")
            .eq("user_id", userId)
            .maybeSingle();
          const cd = bpRow?.campaign_defaults;
          confirmedTax = (cd && typeof cd === "object" && cd.market?.tax) || null;
        }
        if (supabase && userId) {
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
        // The user's real reported CPA, when present, beats every estimate — it
        // anchors the projection + budget floor here exactly as LAYER U does in
        // the plan's computeBudgetRecommendation, so chat and plan never diverge.
        const userReportedCpaCents = actual_cpa_cents && actual_cpa_cents > 0 ? actual_cpa_cents : null;
        console.info("[blot:diag] consult_budget_assessment: inputs", {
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

        // Break-even keys on the ADVERTISED UNIT PRICE, not the basket AOV. For a
        // cold prospecting campaign the honest revenue per conversion is the price
        // of the product the ad sells — a first-time cold buyer buys the pad, not
        // the store's average basket, and the basket AOV isn't ad-attributed. Mirror
        // of effectiveAov / resolveRevenuePerOrder (unit-price default). The chat tool
        // can't see aov_source to distinguish an owner-stated AOV from the
        // shopify_basket proxy, so it defaults to price; the plan-side resolver honors
        // an explicit user_manual AOV, and the plan is authoritative. AOV substitutes
        // only when there's no price at all.
        let breakEvenROAS = null;
        let breakEvenCPA = null;
        // Net of tax when the owner CONFIRMED their prices carry it. A no-op
        // otherwise, so a US advertiser's numbers are byte-identical to before.
        const grossRevenueCents = price_cents ?? aov_cents ?? null;
        const breakEvenRevenueCents = netOfTax(grossRevenueCents, confirmedTax);
        const taxNetted = Boolean(confirmedTax?.asked && confirmedTax?.inclusive)
          && breakEvenRevenueCents !== grossRevenueCents;
        if (margin_percent && margin_percent > 0) {
          // ROAS is a RATIO of revenue to spend, and the revenue the advertiser
          // reports to Meta is the gross (tax-inclusive) figure. So the ROAS
          // target has to rise by the tax fraction to represent the same real
          // margin — it is not simply left alone.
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

        // Funnel projection — same engine + cache as the strategist's Path B
        // Layer 3. Best-effort: returns null on missing inputs / decline, in
        // which case the LLM falls back to industryBenchmarks. Wrapped so a
        // thrown error never blocks the rest of the tool output.
        //
        // Computed BEFORE the viability check so we can pass its product-
        // specific CPA into viability. Otherwise viability falls back to
        // industry-pooled CPA and produces a contradictory learning floor
        // (the "$256 vs $2,721" bug — same concept, two different CPAs).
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
            // MUST match the plan engine's buildFunnelEstimatorContext exactly,
            // or chat and the plan card project different costs. Both now derive
            // recognition from the same Shopify traction via deriveBrandRecognition
            // (above) — same input, same bucket, same funnel cache key. pixel is
            // still null on both surfaces until a real pixel-volume signal is
            // wired through.
            brandRecognition,
            pixelEventCount: null,
          });
        } catch (err) {
          console.warn("[consult_budget_assessment] funnelEstimator threw, falling back to industry benchmarks:", err.message);
        }

        // Product history — this product's OWN past cost per sale/lead. When we
        // have a product_id, the SAME reasoning the plan uses
        // (projectExpectedResultCost) weighs that history against the category
        // funnel so chat and the plan quote one number. Only kept when it
        // actually leaned on history — a pure category passthrough is already
        // covered by funnelProjection, so we don't double-surface it. Best-effort.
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
            console.warn("[consult_budget_assessment] history projection failed:", err.message);
          }
        }

        // ── Effective projection + pin (single source of truth) ──────────
        // One committed cost-per-sale for the whole conversation. Precedence:
        // the user's own reported number > the conversation's pin > this
        // product's history > the category funnel. When a pin already exists
        // we mirror it verbatim, so the chat number and the committed plan
        // number can never diverge; otherwise, once we have a product-scoped
        // estimate, we pin it here for every later surface (chat OR plan).
        let effectiveProjectedCpaCents =
          userReportedCpaCents ?? historyProjection?.cents ?? funnelProjection?.projected_cpa_cents ?? null;
        let effectiveProjectionSource =
          userReportedCpaCents ? "user_reported"
          : historyProjection?.cents ? "product_history"
          : funnelProjection ? "category_funnel" : null;
        let effectiveProjectionConfidence =
          userReportedCpaCents ? "moderate"
          : (historyProjection?.confidence ?? funnelProjection?.confidence ?? null);
        // Range: the funnel already carries a real {low,mid,high}; point
        // sources (history / user-reported) get a symmetric ±20% band so the
        // pin always stores a complete range.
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
        if (existingPin && !userReportedCpaCents) {
          // Mirror the committed number. A fresh user-reported CPA is the one
          // signal allowed to override the pin (and re-pin, below).
          effectiveProjectedCpaCents = existingPin.projected_cpa_range_cents.mid;
          effectiveRange = existingPin.projected_cpa_range_cents;
          effectiveProjectionSource = existingPin.projected_source || effectiveProjectionSource;
          effectiveProjectionConfidence = existingPin.projected_confidence || effectiveProjectionConfidence;
        } else if (product_id && effectiveProjectedCpaCents != null) {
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

        // Viability check only when budget is provided. Pass the committed
        // effective CPA so viability computes the same learning floor as the
        // headline recommendation. Without this, viability re-resolves CPA from
        // industry-pooled benchmarks and contradicts itself.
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

        // ── Precision tiers ──────────────────────────────────────────────
        // Always return a daily recommendation. The `precision` tag tells the
        // LLM how to narrate confidence, and missing_inputs surfaces a
        // recommendations card pointing the user at what to fill to sharpen
        // the answer. The math never comes from training data.
        // Daily recommendation derives from the ONE effective projection via
        // the shared helper — same midpoint CPA and same $5 rounding as the
        // plan cascade, so identical CPA yields an identical daily on both
        // surfaces. Precision tags how the projection was sourced so the LLM
        // narrates confidence honestly; only the category/benchmark/generic
        // tiers can be sharpened with more inputs.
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

        // Below "personalized", surface every gap that would sharpen the
        // answer. product_aov fires whenever aov_cents alone is missing
        // (even if price exists) because AOV is the more accurate input;
        // product_price only fires when BOTH aov_cents and price_cents are
        // missing. AOV is soft — the card detail tells the user it's OK
        // to leave blank when there's no bundle behavior.
        if (precision !== "personalized" && precision !== "personalized_history" && precision !== "user_reported") {
          if (!industryCategory) missingInputs.push({ key: "industry" });
          if (!product_type) missingInputs.push({ key: "product_type" });
          if (!breakEvenRevenueCents) missingInputs.push({ key: "product_price" });
          if (!aov_cents) missingInputs.push({ key: "product_aov" });
          if (!margin_percent) missingInputs.push({ key: "product_margin" });
        }

        const recommendationsPayload = missingInputs.length
          ? { soft: buildMissingInputsRows(missingInputs) }
          : null;

        // ── Structured verdict ───────────────────────────────────────────
        // Two independent signals so the LLM can't soften one by mixing it
        // with the other. budget_verdict compares the user's proposed daily
        // against the learning-phase floor; unit_economics compares the
        // projected CPA against break-even. A budget can be "adequate" by
        // size and still "loss_making_at_projection" by economics — both
        // must be surfaced. Voice rule in shared/voice.js (BUDGET DISCIPLINE)
        // forbids softening either label.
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
        // Unit economics compare the committed effective projected CPA (same
        // value pinned above) against break-even.
        let unit_economics = null;
        if (effectiveProjectedCpaCents && breakEvenCPA) {
          unit_economics =
            effectiveProjectedCpaCents <= breakEvenCPA
              ? "profitable_at_projection"
              : "loss_making_at_projection";
        }

        console.info("[blot:diag] consult_budget_assessment: output", {
          precision,
          daily_recommendation_cents: dailyRecommendationCents,
          daily_recommendation_dollars: Math.round(dailyRecommendationCents / 100),
          funnel_projection_used: !!funnelProjection?.recommended_daily_cents,
          industry_benchmarks_used: !funnelProjection?.recommended_daily_cents && !!benchmarks?.cpa_cents,
          missing_inputs: missingInputs.map((m) => m.key),
          recommendations_card_soft_rows: recommendationsPayload?.soft?.length || 0,
          budget_verdict,
          budget_verdict_ratio,
          unit_economics,
          delivery_outcome: viability?.deliveryOutcome || null,
        });

        const daily_recommendation_display = formatDollars(dailyRecommendationCents);
        // Projected cost-per-sale = the committed midpoint; the range shows the
        // honest low–high spread around it so the user sees the uncertainty
        // before we size on the middle.
        const projected_cpa_display = effectiveProjectedCpaCents != null
          ? formatDollars(effectiveProjectedCpaCents)
          : null;
        const projected_cpa_range_display = effectiveRange
          ? `${formatDollars(effectiveRange.low)}–${formatDollars(effectiveRange.high)}`
          : null;
        const break_even_cpa_display = breakEvenCPA ? formatDollarsPrecise(breakEvenCPA) : null;
        // Say WHY the ceiling is lower than price x margin, or the owner does the
        // naive arithmetic themselves, gets a bigger number, and thinks Blot is wrong.
        const tax_note = taxNetted
          ? `Prices include ${confirmedTax.rate_pct}% tax, so break-even is computed on `
            + `${formatDollarsPrecise(breakEvenRevenueCents)} net, not the `
            + `${formatDollarsPrecise(grossRevenueCents)} shelf price. Say this when you quote the ceiling `
            + `— the owner will otherwise expect the higher figure from price x margin.`
          : null;

        // The recommended daily is a SINGLE number now — the midpoint-sized
        // learning floor — not a low-to-high budget band. The uncertainty the
        // user needs lives in the projected-CPA range above; the budget itself
        // is one figure so there's no "which end do I fund" ambiguity. Kept as
        // *_low_cents / *_range_display (equal to the headline) for output-shape
        // stability with the LLM narration contract.
        const recommendedDailyLowCents = dailyRecommendationCents;
        const recommended_daily_range_display = daily_recommendation_display;

        /**
         * ## ⚠️ THE NUMBER WITHOUT ITS ARITHMETIC IS A NUMBER NOBODY CAN ARGUE WITH
         *
         * Live 2026-09-12 Blot told the owner "the floor to exit learning is around
         * $945/day" and said nothing about where $945 came from. The owner's note: "blot
         * just threw out a random number without any explanation of how it came up with
         * that number."
         *
         * It is not random — it is cost per result × 50 events ÷ 7 days, rounded to $5 —
         * and every input is already on screen. A figure whose derivation is shown is one
         * the owner can check, disagree with, and correct ("my cost per lead is really
         * $40"). A figure that arrives bare is something to either swallow or distrust,
         * and this owner is paying precisely to stop doing the first.
         *
         * ⚠️ HANDED OVER AS A SENTENCE, NOT ASSEMBLED BY THE MODEL. Every figure in it is
         * one the tool computed, so Blot cannot get the arithmetic wrong by restating it.
         */
        const recommended_daily_basis = (dailyRecommendationCents > 0 && effectiveProjectedCpaCents > 0)
          ? `${daily_recommendation_display}/day is ${LEARNING_EVENTS} results a week — what Meta needs `
            + `to finish learning — at ${projected_cpa_display} each, spread over ${LEARNING_DAYS} days. `
            + "SHOW THIS ARITHMETIC whenever you quote the figure. A number with no derivation is one "
            + "they can only swallow or distrust, and if their real cost per result is different from "
            + `${projected_cpa_display} they can only tell you so when they can see it is the input.`
          : null;

        // ── Budget allocation (envelope → pickable options) ───────────────
        // When the user gives an envelope — a recurring MONTHLY budget or a
        // ONE-TIME total — turn it into concrete options tied to the learning
        // floor, instead of naively dividing a monthly by 30 or a total by an
        // assumed duration. The floor here is the daily needed to clear Meta's
        // learning phase (projected CPA × 50 ÷ 7, $5-rounded). Each option says
        // whether it clears learning; the LLM presents the tradeoff and confirms
        // one with the user. Monthly takes precedence when both are somehow set.
        let budget_allocation = null;
        const floorDailyCents = recommendedDailyLowCents || dailyRecommendationCents;
        const envelopeCents = monthly_budget_cents ?? total_budget_cents ?? null;
        const envelopePeriod = monthly_budget_cents ? "monthly" : "total";
        const allocation = computeBudgetAllocationOptions({
          envelopeCents,
          period: envelopePeriod,
          floorDailyCents,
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

        /**
         * ## ⚠️ THE BUDGET BEAT'S TWO FIELDS, WRITTEN FOR THE FIRST TIME
         *
         * FIELDS says `budget` and `economics` belong to this beat, and neither has ever
         * had a writer. The economics pin carries the projection, and the adapter in
         * legacyStrategy.js projects it into `economics` at read time — but `budget`, the
         * number the owner actually agreed to, was projected from nothing at all. It has
         * simply never existed on the document, which is why nothing downstream could
         * tell "they have not named a budget yet" from "we never wrote it down".
         *
         * ⚠️ ONLY WHEN THEY NAMED ONE. Blot must not offer a recommendation until the
         * owner presents a number or asks for one, so an absent `daily_budget_cents` is
         * the common and correct case here — and recording a recommendation as though it
         * were their decision would be the same laundering the goal beat was built to
         * end. OWNER_STATED, because this argument is their number.
         *
         * ⚠️ AND `budget → economics, structure` MEANS THIS CASCADES. Halving the daily
         * budget after a structure was settled marks it stale, which is right: the ad set
         * count and the learning-phase maths were decided against the old number.
         */
        const strategyPatches = [];
        /**
         * ## ⚠️ THE OBJECTIVE THIS TOOL WAS HANDED, RECORDED IF NOBODY ELSE DID
         *
         * `set_campaign_goal` is the goal rung's terminal artifact, and three live runs
         * now show the same thing: Blot recommends an objective, the owner agrees, the
         * tool is not called, the rung does not close, and the recommendation is made
         * again. On 2026-09-12 it went round four times — "yes thats right" at 00:31:45
         * answered by the same recommendation three seconds later — and the objective was
         * not on record until 00:32:14.
         *
         * More instruction has failed three times. What has never failed is a tool that
         * produces something the owner can SEE: this one always gets called, because Blot
         * wants the budget numbers. So it records what it was handed.
         *
         * ⚠️ PROPOSED UNLESS THEY SAID IT, AND NEVER OVER AN EXISTING ANSWER.
         * `objective_origin` already carries the honest distinction and this keeps it: a
         * backfill can close the loop without claiming an agreement nobody gave. If
         * set_campaign_goal DID fire, its record is settled with the owner's own words
         * and must not be overwritten by a weaker one microseconds later.
         */
        if (product_id) {
          const doc = readStrategyWithLegacy(conversation, { productId: product_id });
          if (fieldStatus(doc, "objective") === STRATEGY_STATUS.UNSET) {
            strategyPatches.push({
              name: "objective",
              value: normalizeObjective({ objective, why: null }),
              ...objectiveStanding({
                objectiveOrigin: objective_origin,
                ownerSaid: objective_owner_said,
                transcript: context.history,
              }),
            });
          }
        }
        /**
         * ## ⚠️ A BUDGET RE-PRICED IS A BUDGET NO LONGER STALE, AND NOTHING SAID SO
         *
         * Settling the objective marks the budget stale, correctly — what it BUYS changed.
         * Clearing that flag is a WRITE, and the only writer is this block, which fired
         * only when the model happened to pass `daily_budget_cents` again. On the turn
         * that settles an objective it usually does not: it is confirming a goal, not
         * restating a number.
         *
         * So the budget stayed flagged for the rest of the conversation. Live 2026-09-12
         * a finished plan ended with budget and economics both stale — the strategy audit
         * calls that a critical failure, and the staleness block nags about a number
         * nobody has changed.
         *
         * ⚠️ THE VALUE COMES OFF THE DOCUMENT WHEN THE MODEL DID NOT CARRY IT. Re-writing
         * the SAME number is exactly what "I have re-priced this" means, and it is not a
         * new decision: the source stays owner_stated because it is still their number.
         * Never invents one — with nothing on record and nothing passed, this stays quiet.
         */
        const knownDailyCents = daily_budget_cents > 0
          ? daily_budget_cents
          : fieldValue(readStrategyWithLegacy(conversation, { productId: product_id }), "budget")?.daily_cents ?? null;
        if (knownDailyCents > 0) {
          strategyPatches.push({
            name: "budget",
            value: {
              daily_cents: knownDailyCents,
              currency: adCurrency || "USD",
            },
            status: STRATEGY_STATUS.SETTLED,
            source: STRATEGY_SOURCE.OWNER_STATED,
          });
        }
        if (effectiveProjectedCpaCents != null || breakEvenCPA != null) {
          strategyPatches.push({
            name: "economics",
            value: normalizeEconomics({
              revenue_per_order_cents: breakEvenRevenueCents ?? null,
              margin_pct: Number.isFinite(margin_percent) ? margin_percent : null,
              break_even_cents: breakEvenCPA ?? null,
              projected_cpa_cents: effectiveProjectedCpaCents ?? null,
              projected_cpa_range_cents: effectiveRange ?? null,
              projected_source: effectiveProjectionSource ?? null,
              projected_confidence: effectiveProjectionConfidence ?? null,
              engine: "chat",
            }),
            // Computed, never stated — firm, and never attributable to the owner.
            status: STRATEGY_STATUS.SETTLED,
            source: STRATEGY_SOURCE.BLOT_DERIVED,
          });
        }
        if (strategyPatches.length && product_id) {
          await persistStrategyFields({
            supabase, userId, conversationId, conversation,
            productId: product_id, patches: strategyPatches,
          }).catch(() => null);
        }

        return JSON.stringify({
          daily_recommendation_cents: dailyRecommendationCents,
          daily_recommendation_display,
          // Where that figure comes from, in words. See the note above.
          recommended_daily_basis,
          recommended_daily_low_cents: recommendedDailyLowCents,
          recommended_daily_range_display,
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
          // This product's OWN history, weighed against the category funnel — the
          // number to lead with when present (funnelProjection stays as the
          // labeled category reference so you can show the contrast). rationale
          // explains which evidence won and why (recent/clean/enough).
          ...(historyProjection && {
            history_projection: {
              expected_cost_per_result_cents: historyProjection.cents,
              expected_cost_per_result_display: formatDollars(historyProjection.cents),
              confidence: historyProjection.confidence,
              source: historyProjection.source,
              rationale: historyProjection.rationale,
              weighted_toward: historyProjection.weighted_toward,
            },
            // Only the label — the user's own reported CPA (set above) still wins.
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
