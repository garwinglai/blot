/**
 * Compose `prefilled` payload for `proposePlanDocument` from the strategist's
 * working_draft + context_snapshot.
 *
 * Two responsibilities:
 *   1. SAC fields end-to-end so regulated industries push correctly.
 *   2. v5 hypothesis + audience.ad_sets sourced from the cascade
 *      (`workingDraft.blot_decisions.budget_recommendation`) so the plan
 *      brief's "Projected outcomes" section has data to render.
 *
 * Numbers in `hypothesis.expected_funnel_bands` + `hypothesis.projected_outcomes`
 * come from the SAME cascade that already drove the budget card the user saw
 * upstream (LLM `funnel_estimator` for new accounts, past-data aggregation for
 * users with Meta history, point-CPA sources for product/network learnings).
 * No deterministic playbook fallback when the cascade declines — the founder
 * sees an explainer card instead of fabricated bands.
 */

import { resolveSac } from "./sacResolver";
import { normalizeProjectionToBands } from "@/lib/ads/plan/v5/normalizeProjectionToBands";
import { buildHypothesis } from "@/lib/ads/plan/v5/buildHypothesis";
import { resolveFunnelTaxonomyId } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";
import { buildAudienceAdSets } from "@/lib/ads/plan/v5/buildAudienceAdSets";
import { computeAdSetCount } from "@/lib/ads/business/computeAdSetCount";
import { AUDIENCE_ROLE_MULTIPLIERS } from "@/playbooks/funnelBenchmarkPlaybook";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { applyOfferToEconomics } from "@/lib/ads/business/applyOfferEconomics";
import { seedLivingState } from "@/lib/ads/plan/livingState";
import { defaultOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";
import { toDailyCents } from "@/lib/utils/budget";

/**
 * @param {{
 *   workingDraft: Object,
 *   contextSnapshot: Object,
 *   brandKit?: Object,
 *   businessProfile?: Object,
 * }} args
 * @returns {Object} prefilled payload with SAC + v5 hypothesis + audience
 */
export function composePrefilledFromWorkingDraft({ workingDraft, contextSnapshot, brandKit, businessProfile }) {
  const ui = workingDraft?.user_inputs || {};
  const cs = contextSnapshot || {};
  const bd = workingDraft?.blot_decisions || {};

  const businessName = cs.business?.name || brandKit?.business_name || null;
  const industryLabel = cs.business?.industry || brandKit?.industry || null;
  const businessModel = cs.business?.business_model || brandKit?.business_model || null;

  // AOV + margin cascade — same shape as fusedEmitPlanDocument so the brief
  // and the budget card see identical numbers.
  //
  // AOV: product-level cascade only (override → product.aov_cents → product.price_cents).
  // No fall-back to brand-wide or account-wide AOV — those are weighted catalog
  // averages that distort per-product break-even math (a $10 gift card in a
  // $1000-AOV catalog would get 100× revenue inflation). See
  // src/lib/ads/business/resolveRevenuePerOrder.js + the matching warning in
  // src/lib/ai/agents/strategist/resolvers.js:effectiveAov.
  const product = ui.product_id_choice
    ? (cs.business?.products || []).find(
        (p) => p.id === ui.product_id_choice || p.shopify_product_id === ui.product_id_choice,
      ) || null
    : null;
  // Which funnel this plan's numbers describe. Resolved here, before the
  // hypothesis is built, because it decides which band catalog the projection
  // runs against — not just what gets stamped on the persisted plan.
  const funnelTaxonomyId = resolveFunnelTaxonomyId({
    productType: product?.product_type || null,
    businessModel,
    conversionEvent: bd.proposed_plan?.campaigns?.[0]?.ad_sets?.[0]?.optimization_event
      || bd.decision_context?.conversion_event
      || null,
  });

  const resolvedAov = resolveRevenuePerOrder({
    override: ui.aov_override_cents ? { cents: ui.aov_override_cents } : null,
    product,
    // Subscriptions only (the resolver gates on product_type). Catalog-wide
    // LTV is the right grain here in a way catalog-wide AOV never was: it
    // describes customer retention, not a blended basket across products.
    statedLtvCents: cs.business?.economics?.ltv_cents ?? null,
  });
  const baseAovCents = resolvedAov?.cents ?? null;
  const aovSource = resolvedAov?.source ?? null;
  // Margin is SOURCE-COUPLED with the revenue-per-order above — user override,
  // else THIS product's margin, else null (the gap classifier then surfaces the
  // pricing card). No store-wide fallback: pairing a product-scoped revenue with
  // a catalog-average margin (cs.business.margin_pct / brandKit.profit_margin_percent)
  // fabricates a break-even — the exact split effectiveMargin's lock forbids, which
  // this line previously violated.
  const baseMarginPct = ui.margin_override_pct
    ?? product?.margin_pct
    ?? null;

  // OFFER economics — fold the confirmed offer's margin/AOV hit into the numbers
  // the hypothesis + profitability verdict run on. SAME helper + SAME
  // user_inputs.offer as computeBudgetRecommendation, so the brief's break-even
  // and the budget card's break-even stay identical (no split brain). No offer →
  // passthrough. base_* is preserved for the "40% → 32% after the deal" display.
  const offerEcon = applyOfferToEconomics({ aovCents: baseAovCents, marginPct: baseMarginPct, offer: ui.offer || null });
  const aovCents = offerEcon.aov_cents;
  const marginPct = offerEcon.margin_pct;

  // Budget + duration so plan-level rollup can compute total spend → sales →
  // contribution. Lifetime/weekly/monthly are normalized to daily here, then
  // multiplied by duration downstream — same convention as toDailyCents.
  const budgetIntent = ui.budget_intent || {};
  const durationDays = ui.schedule_intent?.duration_days
    ?? budgetIntent.duration_days
    ?? null;
  const dailyBudgetCents = budgetIntent.amount_cents
    ? toDailyCents(budgetIntent.amount_cents, budgetIntent.period || "daily", durationDays || 14)
    : null;

  // SAC — recompute every emit; user may have changed sub_niche between turns.
  const sac = resolveSac(industryLabel, ui.sub_niche_choice);

  // v5 hypothesis + audience built from the cascade-resolved budget rec.
  const budgetRec = bd.budget_recommendation || null;
  // ⚠️ THE OBJECTIVE DECIDES WHAT ONE CONVERSION IS WORTH, and this projection is
  // the one the plan brief renders. Without it every result is priced at the
  // product's full price, so a LEADS plan showed "Cost per sale" and a return
  // built on booking each signup as a paying customer.
  const seedObjective = bd.proposed_plan?.campaigns?.[0]?.objective || null;
  const unified = normalizeProjectionToBands(budgetRec, {
    aovCents, marginPercent: marginPct, dailyBudgetCents, durationDays,
    objective: seedObjective,
    leadValueCents: ui.lead_value_cents ?? null,
    closeRatePct: ui.close_rate_pct ?? null,
  });
  const cachedBands = product?.expected_bands || [];
  console.info(`[Path C] composePrefilled product=${product?.id || "none"} hasCachedBands=${cachedBands.length > 0} cachedBandsCount=${cachedBands.length} strategistOverlay=${!!unified}`);
  // ⚠️ THE OBJECTIVE DECIDES WHAT ONE CONVERSION IS WORTH, and until 2026-08-19
  // the projection never saw it: every conversion was priced at the product's
  // full price, so a LEADS campaign booked each signup as a paying customer.
  // Resolved here rather than further down (where seedLivingState reads it)
  // because the hypothesis needs it first.
  const hypothesis = buildV5Hypothesis({
    unified,
    productExpectedBands: cachedBands,
    aovCents, marginPercent: marginPct,
    dailyBudgetCents, durationDays,
    funnelTaxonomyId,
    objective: seedObjective,
    // What the owner has told us a lead is worth. Absent on most plans, and
    // absent is a real answer — the projection then says so instead of guessing.
    leadValueCents: ui.lead_value_cents ?? null,
    closeRatePct: ui.close_rate_pct ?? null,
  });
  const audience = buildV5Audience({
    unified, dailyBudgetCents, durationDays,
    // ⚠️ The ad sets used to be stamped PURCHASE whatever the campaign was for.
    objective: seedObjective,
    productExpectedBands: hypothesis.expected_bands || [],
    constraintRegime: sac.regime,
    customerListChoice: ui.customer_list_choice,
    audiences: cs.meta?.audiences || [],
    geo: ui.geo_intent || null,
    cohort: cs.business?.cohort || null,
    targetCpaCents: budgetRec?.target_cpa_cents || hypothesis.target_cpa_band?.point_estimate_cents || null,
  });

  // Snapshot the PRODUCT-TRUTH economics (base, before any offer) — this is the
  // source-input record, and product_focus below reads the same. The offer's
  // effect lives on plan_data.offer + the hypothesis, never here.
  const sourceInputsSnapshot = {
    industry: industryLabel,
    sub_niche: ui.sub_niche_choice || null,
    business_model: businessModel,
    // Three honest revenue fields (base, pre-offer):
    //   price_cents             — unit price (acquisition base)
    //   aov_cents               — TRUE basket AOV (display/context only)
    //   revenue_per_order_cents — break-even base (unit price by default)
    price_cents: product?.price_cents ?? null,
    aov_cents: product?.aov_cents != null && product.aov_cents > 0 ? product.aov_cents : null,
    revenue_per_order_cents: baseAovCents,
    revenue_source: aovSource,
    aov_source: aovSource,
    margin_percent: baseMarginPct,
    pixel_id: ui.pixel_id_choice || cs.meta?.pixel_id || null,
    snapshotted_at: new Date().toISOString(),
  };

  // LLM-articulated plan + decision_context (the strategist's structured
  // output). proposePlanDocument prefers proposed_plan over the deterministic
  // structure builder so push.js sees the LLM's delivery_type, advantage_audience,
  // and excluded_custom_audiences.
  const proposedPlan = bd.proposed_plan || null;
  const decisionContext = bd.decision_context || null;
  const proposedPlanMeta = bd.proposed_plan_meta || null;

  // Seed the INITIAL living_state (P7) — the plan launches carrying state-triggered
  // watch-fors grounded in its own bar, so the first analysis has a thread to build
  // on and the monitor has something to watch from day one. Conversion plans get a
  // break-even watch-for (from the same post-offer economics the hypothesis uses);
  // upper-funnel plans get a cost-per-result watch-for (finally non-empty). The
  // first LLM analysis replaces this default with real judgment.
  /**
   * ⚠️ THE BAR IS PER RESULT, NOT PER SALE. This passed `calculateBreakEvenCPA(aov, margin)`,
   * which is what one SALE has to cost. On a LEADS plan a result is a signup, and the two differ
   * by the close rate — so the seeded watch-for read "cost per lead settles above the $44.25
   * break-even" on a product whose per-lead break-even is a different number entirely. Same class
   * of bug as the sale-break-even-labelled-CPL one in buildScalePauseRules' header, in the copy
   * that reaches the owner on the Monitoring page and in living_state.watching_for.
   *
   * The hypothesis already resolved it a few lines up, from the objective and whatever the owner
   * said about close rates, and it is null when nobody has said anything — which is the honest
   * answer, not a gap to fill. See valuePerResult.js for why there is no benchmark fallback.
   */
  const seededLivingState = seedLivingState({
    objective: seedObjective,
    breakEvenCpaCents: hypothesis?.expected_unit_economics?.break_even_per_result_cents ?? null,
  });

  return {
    // Stamp v5 here so proposePlanDocument's isV5 gate fires. The override
    // in fusedEmitPlanDocument is now redundant.
    plan_version: "5.0",
    built_at: new Date().toISOString(),

    // proposePlanDocument has read prefilled.funnel_taxonomy_id since v5
    // landed but nothing ever set it, so every plan persisted a null.
    funnel_taxonomy_id: funnelTaxonomyId,

    // SAC enforcement
    constraint_regime: sac.regime,
    special_ad_categories: sac.categories,

    source_inputs_snapshot: sourceInputsSnapshot,

    business_model: businessModel,
    business_name: businessName,

    // Canonical product object — the single home for product identity + the
    // ad landing URL. Every surface (creative tab, Meta push, pre-launch
    // checks, dashboard) reads this via planAccessors. `landing_page_url` is
    // loadProducts' field name for the products.product_url column.
    product_focus: product
      ? {
          product_id: product.id || null,
          name: product.name || null,
          price_cents: product.price_cents ?? null,
          margin_percent: baseMarginPct ?? null,
          image_url: product.image_url || null,
          landing_url: product.landing_page_url || null,
        }
      : null,

    // The confirmed OFFER (the deal) as a strategic lever on the plan. Carries
    // its economic effect (base_vs_effective AOV/margin) so the brief + analyzer
    // can show what the deal costs. null when the campaign runs at full price.
    offer: ui.offer
      ? { ...ui.offer, economics: offerEcon.applied ? offerEcon : null }
      : null,

    // The initial living plan thread (P7) — thesis_status, phase, and the
    // state-triggered watch-fors this plan launches on. Evolved by the analyzer
    // on every read thereafter. null when the objective couldn't be resolved.
    living_state: seededLivingState,

    // v5 hypothesis + audience for the projected-outcomes section
    hypothesis,
    audience,

    // LLM strategist outputs
    proposed_plan: proposedPlan,
    decision_context: decisionContext,
    proposed_plan_meta: proposedPlanMeta,
  };
}

/**
 * Build the v5 hypothesis object.
 *
 * Path C (2026-05-26): bands come from `products.expected_bands` (refreshed
 * by `refreshProductBands` service, cached 90 days). Strategist's `unified`
 * projection overlays the 3 metrics it computes (CPM, CTR, CVR) since those
 * may be fresher per-chat than the cached values.
 *
 * When product bands are missing (new product, never refreshed), the
 * hypothesis is composed with tier3_unavailable bands — plan still
 * generates, brief surfaces the "refresh benchmarks" CTA. The lazy fallback
 * triggers a refresh on the next plan attempt.
 */
function buildV5Hypothesis({
  unified, productExpectedBands, aovCents, marginPercent,
  dailyBudgetCents, durationDays, funnelTaxonomyId,
  objective, leadValueCents, closeRatePct,
}) {
  const launchDate = new Date().toISOString();

  // Overlay strategist-fresh CPM/CTR/CVR onto the cached product bands.
  // Strategist values are typically per-chat fresh research; product cache
  // is 90-day. When both exist, strategist wins for the metrics it covers.
  const baseBands = overlayUnifiedOntoCached(productExpectedBands || [], unified);

  const base = buildHypothesis({
    expectedBands: baseBands,
    aovCents, marginPercent,
    dailyBudgetCents, durationDays,
    launchDate,
    // Decides whether the terminal CVR is read from the `purchase` or the
    // `signup` band, and which catalog the synthetic bands emit against.
    funnelTaxonomyId,
    // Decides what a conversion is WORTH. Different question, same plan.
    objective, leadValueCents, closeRatePct,
  });

  return {
    ...base,
    // `base.expected_bands` is authoritative (Path C: from product cache +
    // strategist overlay). `projected_outcomes` stays as the founder-view
    // payload (PlanBriefV5 still renders it for the "Projected outcomes"
    // section — separate concern from the bands array).
    projected_outcomes: unified || null,
  };
}

/**
 * Overlay strategist's `unified` projection ranges onto the cached product
 * bands. Strategist's CPM/CTR/CVR (when present) replace the cached values
 * for those 3 metrics — they're typically per-chat fresh research vs 90-day
 * cached. Other 9-10 metrics in the cached bands array pass through unchanged.
 */
function overlayUnifiedOntoCached(cachedBands, unified) {
  if (!unified) return cachedBands;
  const overlays = unifiedToBandOverlays(unified);
  if (overlays.size === 0) return cachedBands;

  const result = cachedBands.map((b) => {
    const overlay = overlays.get(b.metric);
    return overlay ? { ...b, ...overlay } : b;
  });
  // Add any overlay metrics not already in cached (rare — usually cache has all).
  for (const [metric, overlay] of overlays.entries()) {
    if (!result.some((b) => b.metric === metric)) {
      result.push(overlay);
    }
  }
  return result;
}

function unifiedToBandOverlays(unified) {
  const map = new Map();
  const source = {
    tier: "tier1_strategist_unified",
    tier_label: "Strategist projection (per-chat fresh research)",
    attribution_text: unified?.source_label || unified?.source_attribution || "Strategist projection",
    evidence_link: null,
  };
  const confidence = unified?.confidence || "moderate";

  if (unified?.cpm_range) {
    // cpm_range is in cents in unified; band cpm metric is in USD
    map.set("cpm", {
      metric: "cpm",
      low: unified.cpm_range.low / 100,
      high: unified.cpm_range.high / 100,
      point: unified.cpm_range.mid != null ? unified.cpm_range.mid / 100 : null,
      source, confidence,
    });
  }
  if (unified?.ctr_range) {
    map.set("click", {
      metric: "click",
      low: unified.ctr_range.low, high: unified.ctr_range.high,
      point: unified.ctr_range.mid ?? null,
      source, confidence,
    });
  }
  if (unified?.cvr_range) {
    map.set("purchase", {
      metric: "purchase",
      low: unified.cvr_range.low, high: unified.cvr_range.high,
      point: unified.cvr_range.mid ?? null,
      source, confidence,
    });
  }
  return map;
}

/**
 * Build the v5 audience.ad_sets[] from the cascade-sourced ranges.
 * Per-ad-set bands apply AUDIENCE_ROLE_MULTIPLIERS to the LLM base so
 * retargeting ad sets get realistically-higher CTR/CVR expectations than
 * cold prospecting (preserves analyzer accuracy across roles).
 */
function buildV5Audience({
  unified, dailyBudgetCents, durationDays,
  productExpectedBands = [],
  constraintRegime, customerListChoice, audiences, geo,
  cohort, targetCpaCents, objective = null,
}) {
  // Mirror computeAdSetCount inputs from cohort + budget — same gate
  // prefillPlanFields uses for the bulk-intake path.
  const adSetDecision = computeAdSetCount({
    cohortRepeatRate: cohort?.repeat_rate ?? null,
    cohortSize: cohort?.size ?? null,
    cohortMatchCount: cohort?.match_count ?? null,
    dailyBudgetCents: dailyBudgetCents || 0,
    targetCpaCents: targetCpaCents || 0,
    launchDate: new Date().toISOString(),
    durationDays: durationDays || null,
  });

  const customerListAudiences = (() => {
    if (!customerListChoice || customerListChoice === "cold_prospecting") return null;
    const row = (audiences || []).find((a) => a.id === customerListChoice);
    if (!row) return null;
    return {
      past_customers_audience_id: row.past_customers_audience_id || row.id,
      lookalike_audience_id: row.lookalike_audience_id || null,
    };
  })();

  return {
    ad_sets: buildAudienceAdSets({
      adSetCount: adSetDecision.count,
      dailyBudgetCents: dailyBudgetCents || 0,
      geo,
      customerListAudiences,
      /**
       * ⚠️ THE EVENT FOLLOWS THE OBJECTIVE. This was the constant "PURCHASE", so every
       * ad set on a Leads, Traffic, Awareness or Engagement plan was seeded to optimize
       * for purchases. The one map lives in resolveOptimization.js; this reads it rather
       * than keeping a copy.
       */
      optimizationEvent: defaultOptimizationEvent(objective),
      // Path C: per-ad-set bands derive from the same product-cached bands
      // the campaign hypothesis uses, with audience-role multipliers applied
      // per role. bandsFromUnified is legacy (old shape) — bandsFromProductForRole
      // applies role multipliers to the new-shape product bands.
      // For prospecting (default): pass the product bands as-is.
      // For retargeting: apply role multipliers via buildBandsForRole.
      expectedBands: productExpectedBands || [],
      buildBandsForRole: productExpectedBands?.length
        ? (role) => applyRoleMultipliersToBands(productExpectedBands, role)
        : null,
      constraintRegime,
    }),
  };
}

/**
 * Apply role-specific multipliers to the new-shape bands array. Path C
 * version of `bandsFromUnifiedForRole` — works directly on `ExpectedBand`
 * entries instead of converting unified-shape projections.
 *
 * Multiplier mapping:
 *   click    → ctr_multiplier
 *   purchase → cvr_multiplier
 *   cpm      → cpm_multiplier
 *   atc      → atc_per_lpv_multiplier
 * Metrics without a multiplier (hook, lpv, frequency, hold_rate, cpc,
 * ic_per_atc, purchase_per_ic, aov, roas, margin_adjusted_roas) pass
 * through unchanged — no research-backed role multiplier exists for them.
 */
const METRIC_TO_ROLE_MULTIPLIER_KEY = Object.freeze({
  click: "ctr",
  purchase: "cvr",
  cpm: "cpm",
  atc: "atc_per_lpv",
});

function applyRoleMultipliersToBands(bands, role) {
  if (!Array.isArray(bands) || bands.length === 0) return [];
  const mult = AUDIENCE_ROLE_MULTIPLIERS[role] || AUDIENCE_ROLE_MULTIPLIERS.prospecting;
  return bands.map((b) => {
    const key = METRIC_TO_ROLE_MULTIPLIER_KEY[b.metric];
    if (!key) return b;
    const factor = mult[key];
    if (!factor || factor === 1) return b;
    return {
      ...b,
      low: b.low != null ? b.low * factor : null,
      high: b.high != null ? b.high * factor : null,
      point: b.point != null ? b.point * factor : null,
    };
  });
}

