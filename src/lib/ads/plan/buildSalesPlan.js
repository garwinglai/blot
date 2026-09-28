/**
 * buildSalesPlan — produces the campaign + ad_sets + economics + audit
 * sections of plan_data for OUTCOME_SALES campaigns.
 *
 * Target state on Meta: ADVANTAGE_PLUS_SALES.
 *
 * Key rules:
 *   - 1 campaign. CBO (budget at campaign level). bid_strategy LOWEST_COST.
 *   - 1 or 2 ad sets via computeAdSetCount. Default prospecting; add retention
 *     only when cohort economics + budget justify it.
 *   - Prospecting: Advantage+ Audience ON, lookalike as signal, exclude past.
 *   - Retention: Advantage+ Audience OFF, direct-target past customers.
 *   - Optimization event cascade (PURCHASE → ATC → VC → LinkClick) based on
 *     projected weekly conversions.
 */

import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { computeOptimizationEvent, OptimizationEvent } from "@/lib/ads/business/computeOptimizationEventCascade";
import { calculateMinBudgetForLearning } from "@/lib/ads/business/mathHelpers";
import { resolveAdSetCount, splitDailyBudgetByCount } from "@/lib/ads/business/computeAdSetCount";
import { readableAdCeiling } from "@/lib/ads/business/computeAdsPerAdSet";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { PLAN_VERSION, ADVANTAGE_STATE_BY_OBJECTIVE, AD_SET_ROLE } from "./planDataSchema";
import { buildAdSet } from "./helpers/buildAdSet";
import { buildProspectingTargeting, buildRetentionTargeting } from "./helpers/buildTargeting";
import { resolveBidStrategy } from "@/playbooks/bidStrategy";
import { buildAdSetName } from "./naming";
import { formatMoney } from "@/lib/utils/money";

const OPTIMIZATION_EVENT_TO_META = {
  PURCHASE: "PURCHASE",
  INITIATE_CHECKOUT: "INITIATE_CHECKOUT",
  ADD_TO_CART: "ADD_TO_CART",
  VIEW_CONTENT: "VIEW_CONTENT",
  LINK_CLICK: "LINK_CLICK",
};

// Conversion-event "depth" — closer to a purchase = deeper. The feasibility
// cascade sets a CEILING (the deepest event the budget can feed ~50/week); the
// strategist may choose that or anything SHALLOWER (e.g. optimize on add-to-cart
// to gather signal faster on a cold pixel), but a choice DEEPER than feasible is
// clamped down so Meta can actually exit the learning phase.
const EVENT_DEPTH = {
  PURCHASE: 4,
  INITIATE_CHECKOUT: 3,
  ADD_TO_CART: 2,
  VIEW_CONTENT: 1,
  LINK_CLICK: 0,
};

/**
 * @typedef {Object} AovOverride
 * @property {number} cents          — per-order revenue (omni_purchase value / count)
 * @property {number} sample         — purchase count behind the cents value
 * @property {number} window_days    — lookback window the cents value covers
 * @property {string} synced_at      — ISO timestamp of the Meta insights fetch
 * @property {string} campaign_id    — Meta campaign ID the AOV was computed from
 * @property {string} campaign_name  — Display name for provenance
 */

/**
 * @typedef {Object} BuildSalesPlanInput
 * @property {string} brand_name
 * @property {Object} product_focus — { product_id, name, price_cents, margin_percent, image_url?, landing_page_url?, aov_cents? }
 *   aov_cents is the basket AOV for orders containing this product (preferred over price_cents
 *   for per-order revenue math). When omitted, the resolver falls back to price_cents. See
 *   src/lib/ads/business/resolveRevenuePerOrder.js for the full cascade.
 * @property {Object} geo
 * @property {Object} budget — { period: "daily"|"lifetime", daily_budget_cents?, lifetime_budget_cents? }
 * @property {Object} schedule — { start_date, end_date, duration_days }
 * @property {string|null} pixel_id
 * @property {Object|null} customer_list_audiences — resolved past-customer / lookalike audience IDs
 * @property {Object|null} cohort — repeat-purchase cohort metrics
 * @property {number|null} [contribution_buffer_pct] — default 0.30
 * @property {AovOverride|null} [aov_cents_override] — optional per-plan AOV from a past Meta campaign.
 *   When supplied, economics.aov_cents resolves to override.cents instead of product_focus.price_cents,
 *   so break-even math reflects actual per-order revenue (which is bundle/discount-aware) rather than
 *   the product's unit price. product_focus.price_cents is left untouched for product-display purposes.
 */

/**
 * @param {BuildSalesPlanInput} input
 * @returns {{ campaign, ad_sets, economics, audit }} partial plan_data (no top-level objective/constraint wrapping)
 */
export function buildSalesPlan(input) {
  const {
    // The account currency, so persisted explanation strings are not in dollars.
    currency = "USD",
    brand_name,
    product_focus,
    geo,
    budget,
    schedule,
    pixel_id,
    customer_list_audiences,
    cohort,
    contribution_buffer_pct = 0.30,
    // What a result is expected to cost (planGoal.js). Sizes the budget math when present.
    expected_cost_per_result_cents = null,
    aov_cents_override = null,
    // The strategist's choice (merged into input by runAdaptiveStrategist).
    // Undefined on the deterministic / flag-off path → builder computes its own
    // (golden-locked behavior). When present, the LLM drives, clamped by math.
    optimization_event: chosen_event = null,
    structure_approach = null,
    // The strategist's DECIDED ad count (from campaignPlanInputSchema.ad_count →
    // agreed_ad_count). Sizes the prospecting test; honored, clamped only to
    // readability. Null on the deterministic path → legacy default.
    ad_count: chosen_ad_count = null,
    // Cost-per-sale posture the strategist read from the user's stated goal
    // ("keep every sale profitable" → profit_protective). Drives the bid
    // strategy via the bidStrategy playbook. Null → automatic (the default).
    bid_posture = null,
  } = input;

  const auditEntries = [];

  // ─ Resolve AOV ──────────────────────────────────────────────────────────
  // economics.aov_cents = "per-order revenue", which is what break-even math
  // needs. Resolved via the shared cascade (past_campaign_aov →
  // product_basket_aov → product_price) so plan-build math agrees with the
  // strategist-phase math in lib/ai/agents/strategist/resolvers.js.
  //
  // Legacy callers pass product_focus.price_cents only (with aovCents already
  // resolved upstream and squished into that field) — the cascade still
  // resolves to that value, so this is backward-compatible. New callers
  // should pass product_focus.aov_cents (basket AOV) separately from
  // product_focus.price_cents (unit price) so the cascade can do its job.
  const resolvedRevenue = resolveRevenuePerOrder({
    override: aov_cents_override,
    product: product_focus,
  });
  const aov_cents = resolvedRevenue?.cents ?? product_focus.price_cents;
  const aov_source = resolvedRevenue?.source || "product_price";

  // ─ Derive economics ─────────────────────────────────────────────────────
  const target_cpa_cents = computeTargetCpa(
    aov_cents,
    product_focus.margin_percent,
    contribution_buffer_pct,
  );
  auditEntries.push({
    key: "target_cpa_cents",
    inputs: {
      aov_cents,
      margin_percent: product_focus.margin_percent,
      buffer_pct: contribution_buffer_pct,
    },
    output: target_cpa_cents,
    reason_code: "aov_margin_buffer",
    explanation: `We aim for ${formatMoney(target_cpa_cents, currency, { precision: "exact" })} CPA — ${Math.round((1 - contribution_buffer_pct) * 100)}% of your gross margin per sale. Reserves ${Math.round(contribution_buffer_pct * 100)}% contribution.`,
  });

  // ⚠️ EVERYTHING BELOW IS SIZED ON WHAT A SALE IS EXPECTED TO COST (planGoal.js, handed in by the
  // strategy), because that is what the budget buys. The learning floor, weekly results and ad
  // counts used to be sized on the margin-derived target above, which on a leads plan is a per-SALE
  // figure and on Blot's own plan was half the market price, so it promised twice the volume.
  const sizing_cost_cents = expected_cost_per_result_cents > 0 ? expected_cost_per_result_cents : target_cpa_cents;
  auditEntries.push({
    key: "sizing_cost_cents",
    inputs: { expected_cost_per_result_cents: expected_cost_per_result_cents ?? null, target_cpa_cents },
    output: sizing_cost_cents,
    reason_code: expected_cost_per_result_cents > 0 ? "expected_cost" : "target_fallback",
    explanation: `Budget and ad counts are sized on ${formatMoney(sizing_cost_cents, currency, { precision: "exact" })} per sale.`,
  });

  if (aov_source === "past_campaign_aov" && aov_cents_override) {
    auditEntries.push({
      key: "aov_override",
      inputs: {
        campaign_id: aov_cents_override.campaign_id,
        campaign_name: aov_cents_override.campaign_name,
        sample: aov_cents_override.sample,
        window_days: aov_cents_override.window_days,
        product_unit_price_cents: product_focus.price_cents,
      },
      output: aov_cents_override.cents,
      reason_code: "past_meta_campaign_aov",
      explanation: `AOV per order: ${formatMoney(aov_cents_override.cents, currency, { precision: "exact" })} from past campaign "${aov_cents_override.campaign_name}" (averaged over ${aov_cents_override.sample} purchase${aov_cents_override.sample === 1 ? "" : "s"} in the last ${aov_cents_override.window_days} days). Reflects actual per-order revenue from a comparable campaign rather than the product's unit price (${formatMoney(product_focus.price_cents, currency, { precision: "exact" })} per unit).`,
    });
  } else if (aov_source === "product_basket_aov") {
    auditEntries.push({
      key: "aov_source",
      inputs: { product_unit_price_cents: product_focus.price_cents },
      output: aov_cents,
      reason_code: "product_basket_aov",
      explanation: `AOV per order: ${formatMoney(aov_cents, currency, { precision: "exact" })} from basket history (orders containing this product, captures cross-sell + bundle uplift). Product unit price is ${formatMoney(product_focus.price_cents, currency, { precision: "exact" })}.`,
    });
  } else if (aov_source === "product_price") {
    auditEntries.push({
      key: "aov_source",
      inputs: { product_unit_price_cents: product_focus.price_cents },
      output: aov_cents,
      reason_code: "product_price_fallback",
      explanation: `AOV per order: ${formatMoney(aov_cents, currency, { precision: "exact" })} from product unit price (no basket AOV available yet). Under-counts cross-sell — connect order history for a more accurate per-order revenue figure.`,
    });
  }

  const min_daily_budget_cents = calculateMinBudgetForLearning(sizing_cost_cents, 50);
  const daily_budget_cents = budget.period === "daily"
    ? budget.daily_budget_cents
    : Math.round((budget.lifetime_budget_cents || 0) / (schedule.duration_days || 1));
  const projected_weekly_conversions = sizing_cost_cents > 0
    ? Math.floor((daily_budget_cents * 7) / sizing_cost_cents)
    : 0;

  // ─ Optimization event cascade ───────────────────────────────────────────
  // Without a pixel, Meta has no conversion signal to optimize against — every
  // OFFSITE_CONVERSIONS event (PURCHASE / ADD_TO_CART / VIEW_CONTENT) requires
  // a pixel to track. Force LINK_CLICK in that case, and log the pixel gap
  // separately so the user sees "connect a pixel" rather than a budget scold.
  const hasPixel = !!pixel_id;
  const feasibleCeiling = computeOptimizationEvent(daily_budget_cents, sizing_cost_cents);
  const chosenDepth = chosen_event != null ? EVENT_DEPTH[chosen_event] : null;
  let optimization_event;
  let optEventReasonCode;
  let optEventExplanation;
  if (chosenDepth != null) {
    // Strategist chose the event → it IS the recommendation. A missing pixel or
    // a budget below the learning floor are GATES/NOTES, never a silent downgrade
    // to Link Click. The pixel requirement is objective-driven (planNeedsPixel)
    // and blocks LAUNCH in Review until a pixel is connected — the plan still
    // recommends the conversion event the strategist chose. This keeps the plan,
    // its reasoning, and the push intent in agreement.
    optimization_event = chosen_event;
    optEventReasonCode = "strategist_choice";
    if (!hasPixel) {
      optEventExplanation = `Optimizing for ${humanEvent(chosen_event)}. A Meta pixel is needed before launch so Meta can track and learn on this event — that's a Review step, not a reason to change the plan.`;
    } else if (chosenDepth > EVENT_DEPTH[feasibleCeiling]) {
      optEventExplanation = `Optimizing for ${humanEvent(chosen_event)} — the strategist's call. At ${formatMoney(daily_budget_cents, currency, { precision: "whole" })}/day this is below the ~50 events/week Meta wants to exit learning, so expect a learning-limited start. More budget, or a cheaper event like ${humanEvent(feasibleCeiling)}, would speed learning.`;
    } else {
      optEventExplanation = `Optimizing for ${humanEvent(chosen_event)} — your budget supports ~50+/week, enough for Meta to learn directly on it.`;
    }
  } else if (!hasPixel) {
    // Deterministic path (no strategist choice), no pixel → keep the historical
    // Link Click fallback. The golden fixtures exercise this branch.
    optimization_event = OptimizationEvent.LINK_CLICK;
    optEventReasonCode = "no_pixel_fallback";
    optEventExplanation = "No Meta pixel connected — Meta can't optimize for purchases without conversion tracking. Falling back to Link Click: you'll pay for traffic to your landing page, not purchases. Connect a pixel to enable Purchase optimization.";
  } else {
    // Deterministic feasibility cascade (byte-identical to before).
    optimization_event = feasibleCeiling;
    optEventReasonCode = eventReasonCode(optimization_event, projected_weekly_conversions);
    optEventExplanation = eventExplanation(optimization_event, projected_weekly_conversions);
  }
  auditEntries.push({
    key: "optimization_event",
    inputs: { daily_budget_cents, sizing_cost_cents, has_pixel: hasPixel },
    output: optimization_event,
    reason_code: optEventReasonCode,
    explanation: optEventExplanation,
  });

  // ─ Ad set count decision ────────────────────────────────────────────────
  // Unified model: the strategist's structure_approach owns the "is retention
  // worth it?" judgment; resolveAdSetCount applies the validity (audience must
  // exist) + feasibility (budget clears learning on both) clamps. With no
  // strategist input it falls back to the full deterministic gate tree, so the
  // golden fixtures (which pass no structure_approach) are byte-identical.
  const hasRetentionAudience = !!customer_list_audiences?.past_customers_audience_id;
  const adSetCount = resolveAdSetCount({
    structureApproach: structure_approach,
    cohortRepeatRate: cohort?.repeat_rate,
    cohortSize: cohort?.size,
    cohortMatchCount: cohort?.match_count,
    dailyBudgetCents: daily_budget_cents,
    targetCpaCents: sizing_cost_cents,
    hasRetentionAudience,
  });
  const effectiveCount = adSetCount.count;
  auditEntries.push({
    key: "ad_set_count",
    inputs: {
      cohort_size: cohort?.size || 0,
      repeat_rate: cohort?.repeat_rate || 0,
      daily_budget_cents,
      sizing_cost_cents,
    },
    output: { count: effectiveCount, retention_eligible: adSetCount.retentionEligible },
    reason_code: adSetCount.reason,
    explanation: adSetCountExplanation(adSetCount, cohort, daily_budget_cents, currency),
  });

  // ─ Budget split ─────────────────────────────────────────────────────────
  const split = splitDailyBudgetByCount(daily_budget_cents, effectiveCount);

  // ─ Build ad sets ────────────────────────────────────────────────────────
  const ad_sets = [];
  const metaEvent = OPTIMIZATION_EVENT_TO_META[optimization_event] || "PURCHASE";

  // Prospecting ad set (always) — carries the strategist's decided ad count.
  ad_sets.push(buildAdSet({
    role: AD_SET_ROLE.PROSPECTING,
    budget_split_pct: effectiveCount === 2 ? 75 : 100,
    campaign_daily_budget_cents: daily_budget_cents,
    optimization_goal: optimization_event === "LINK_CLICK" ? "LINK_CLICKS" : "OFFSITE_CONVERSIONS",
    optimization_event: metaEvent,
    targeting_core: buildProspectingTargeting({ geo, audiences: customer_list_audiences }),
    advantage_audience: 1,
    target_cpa_cents: sizing_cost_cents,
    duration_days: schedule?.duration_days,
    chosen_ad_count,
  }));

  // Retention ad set (conditional)
  if (effectiveCount === 2) {
    ad_sets.push(buildAdSet({
      role: AD_SET_ROLE.RETENTION,
      budget_split_pct: 25,
      campaign_daily_budget_cents: daily_budget_cents,
      optimization_goal: "OFFSITE_CONVERSIONS",
      optimization_event: metaEvent,
      targeting_core: buildRetentionTargeting({ geo, audiences: customer_list_audiences }),
      advantage_audience: 0, // Don't expand past the retention cohort
      target_cpa_cents: sizing_cost_cents,
      duration_days: schedule?.duration_days,
    }));
  }
  // Named the way push names them, from what each ad set now is.
  for (const adSet of ad_sets) adSet.name = buildAdSetName(adSet, { planData: { objective: "OUTCOME_SALES" } });

  // Surface when the strategist's decided ad count was bounded by readability,
  // so the brief can show it (never a silent clamp). reason_code reflects
  // whether Blot's number stood or the signal capped it.
  const prospectingAds = ad_sets[0].ads_per_ad_set;
  const readableCeil = readableAdCeiling({
    dailyAdSetSpendCents: split.prospecting,
    targetCpaCents: sizing_cost_cents,
    durationDays: schedule?.duration_days,
  });
  // Physically clamped: the budget couldn't fund the decided count with enough
  // daily spend per ad to deliver at all.
  const adCountClamped =
    chosen_ad_count != null && chosen_ad_count > 0 && prospectingAds < Math.round(chosen_ad_count);
  // Directional read: Blot deliberately ran MORE ads than read cleanly, trading a
  // clean per-ad winner for breadth (Meta allocates across them). Only meaningful
  // when Blot decided the count — the deterministic path keeps its legacy audit.
  const directionalRead = chosen_ad_count != null && readableCeil != null && prospectingAds > readableCeil;
  auditEntries.push({
    key: "ads_per_ad_set",
    inputs: {
      prospecting_spend: split.prospecting,
      retention_spend: split.retention,
      sizing_cost_cents,
      ...(chosen_ad_count != null && { strategist_ad_count: Math.round(chosen_ad_count) }),
      ...(chosen_ad_count != null && readableCeil != null && { readable_ceiling: readableCeil }),
    },
    output: {
      prospecting: prospectingAds,
      retention: ad_sets[1]?.ads_per_ad_set || null,
    },
    reason_code: adCountClamped
      ? "ad_count_clamped_to_budget"
      : directionalRead
        ? "directional_read"
        : chosen_ad_count != null
          ? "strategist_ad_count"
          : "budget_signal_tier",
    explanation: adCountClamped
      ? `You picked ${Math.round(chosen_ad_count)} ads, but at ${formatMoney(split.prospecting, currency, { precision: "whole" })}/day only ${prospectingAds} can each get enough daily spend to deliver — so the test runs ${prospectingAds}.`
      : directionalRead
        ? `Running ${prospectingAds} ads for a directional read — at this budget about ${readableCeil} would read as a statistically clean winner, so Meta leans toward the stronger creative rather than declaring a clean winner.`
        : `Prospecting gets ${prospectingAds} ads at ${formatMoney(split.prospecting, currency, { precision: "whole" })}/day.${ad_sets[1] ? ` Retention gets ${ad_sets[1].ads_per_ad_set} at ${formatMoney(split.retention, currency, { precision: "whole" })}/day.` : ""}`,
  });

  // ─ Bid strategy ───────────────────────────────────────────────────────────
  // Automatic by default (right for a fresh test). The bidStrategy playbook only
  // deviates on a named trigger — today: a profit-protective posture gets a cost
  // cap at break-even. break_even_cents = per-order contribution margin.
  const break_even_cents =
    product_focus.margin_percent > 0 ? Math.round(aov_cents * (product_focus.margin_percent / 100)) : null;
  const bid = resolveBidStrategy({ posture: bid_posture, breakEvenCents: break_even_cents });
  auditEntries.push({
    key: "bid_strategy",
    inputs: { posture: bid_posture, break_even_cents },
    output: { strategy: bid.strategy, amount_cents: bid.amountCents },
    reason_code: bid.reasonCode,
    explanation: bid.reason,
  });

  // ─ Campaign ─────────────────────────────────────────────────────────────
  const campaign = {
    name: `${brand_name} — ${product_focus.name}`,
    objective: "OUTCOME_SALES",
    buying_type: "AUCTION",
    bid_strategy: bid.strategy,
    bid_amount_cents: bid.amountCents,
    bid_rationale: bid.reason,
    budget_period: budget.period,
    daily_budget_cents: budget.period === "daily" ? daily_budget_cents : null,
    lifetime_budget_cents: budget.period === "lifetime" ? budget.lifetime_budget_cents : null,
    schedule: {
      start_date: schedule.start_date,
      end_date: schedule.end_date,
      duration_days: schedule.duration_days,
    },
    expected_advantage_state: ADVANTAGE_STATE_BY_OBJECTIVE.OUTCOME_SALES,
    promoted_object: buildSalesPromotedObject(pixel_id, metaEvent),
  };

  // ─ Economics block ──────────────────────────────────────────────────────
  // Three honest revenue fields:
  //   price_cents             — unit price (acquisition base, product truth)
  //   aov_cents               — TRUE basket AOV (display/context only)
  //   revenue_per_order_cents — break-even base (override-aware; = unit price by
  //                             default). aov_provenance carries its source.
  const economics = {
    price_cents: product_focus.price_cents ?? null,
    aov_cents: product_focus.aov_cents != null && product_focus.aov_cents > 0 ? product_focus.aov_cents : null,
    revenue_per_order_cents: aov_cents,
    revenue_source: aov_source,
    margin_percent: product_focus.margin_percent,
    target_cpa_cents,
    min_daily_budget_cents,
    projected_weekly_conversions,
    expected_cpa_cents: null, // Filled by prefillPlanFields (Bayesian blend)
    contribution_buffer_pct,
    aov_provenance: aov_source === "past_campaign_aov" && aov_cents_override
      ? {
          source: "past_meta_campaign",
          campaign_id: aov_cents_override.campaign_id,
          campaign_name: aov_cents_override.campaign_name,
          sample: aov_cents_override.sample,
          window_days: aov_cents_override.window_days,
          synced_at: aov_cents_override.synced_at,
        }
      : { source: aov_source },
  };

  return { campaign, ad_sets, economics, audit: { entries: auditEntries } };
}

function buildSalesPromotedObject(pixel_id, event) {
  return {
    pixel_id: pixel_id || null,
    custom_event_type: pixel_id ? event : null,
    page_id: null,
    application_id: null,
    object_store_url: null,
  };
}


function eventReasonCode(event, projectedWeekly) {
  if (event === OptimizationEvent.PURCHASE) return "weekly_purchases_above_50";
  if (event === OptimizationEvent.ADD_TO_CART) return "cascade_to_atc";
  if (event === OptimizationEvent.VIEW_CONTENT) return "cascade_to_vc";
  return "cascade_to_link_click";
}

function eventExplanation(event, projectedWeekly) {
  if (event === OptimizationEvent.PURCHASE) {
    return `You'll generate ~${projectedWeekly} purchases per week — well above Meta's 50-event learning threshold.`;
  }
  if (event === OptimizationEvent.ADD_TO_CART) {
    return `Purchases are below 50/week (projected ~${projectedWeekly}). Optimizing on Add-to-Cart instead — cheaper upstream signal Meta can learn from.`;
  }
  if (event === OptimizationEvent.VIEW_CONTENT) {
    return `Purchases + carts are below 50/week combined. Optimizing on Landing Page View to give Meta enough signal to learn.`;
  }
  return `Budget can't support conversion optimization. Falling back to Link Click — you'll get traffic, but not optimized for sales.`;
}

function adSetCountExplanation(decision, cohort, dailyBudget, currency = "USD") {
  if (decision.count === 2) {
    return `Your product has ${cohort?.size?.toLocaleString() || "?"} customers with a ${Math.round((cohort?.repeat_rate || 0) * 100)}% repeat rate. Retention is economically justified, and your budget supports both ad sets through Meta's learning phase.`;
  }
  switch (decision.reason) {
    case "no_cohort":
      // "no_cohort" means we have no repeat-purchase data for this product —
      // either Shopify isn't connected, or Shopify is connected but has no
      // matching orders. A customer list (CSV upload) by itself isn't cohort
      // data; cohort comes from Shopify orders tied to the selected product.
      return "Not enough order history for this product yet. Retention ads need ~1,000+ repeat customers — connect Shopify (or let order history build up) to enable a retention ad set.";
    case "small_cohort":
      return `Customer cohort (${cohort?.size?.toLocaleString() || 0}) is under 1,000. Running prospecting only; grow the list to justify retention.`;
    case "low_repeat_rate":
      return `Only ${Math.round((cohort?.repeat_rate || 0) * 100)}% of customers repeat — below the 25% threshold. Retention budget would be better spent on acquisition.`;
    case "low_match_quality":
      return "Match rate on Meta is below 40% — list quality is too low for a viable retention ad set. Running prospecting only.";
    case "budget_insufficient":
      return `Budget of ${formatMoney(dailyBudget, currency, { precision: "whole" })}/day can't sustain both ad sets through Meta's learning phase. Running prospecting only — increase budget to split.`;
    case "retention_no_audience":
      return "Your cohort could support a retention ad set, but no past-customers audience is connected yet, so we're running prospecting only. Upload or connect your customer list to unlock a dedicated retention ad set.";
    case "strategist_prospecting_only":
      return "Running a single broad prospecting ad set — Advantage+ Audience finds the right people inside one ad set, and the budget stays focused on learning.";
    default:
      return "Running a single prospecting ad set.";
  }
}

// Plain-language label for a Meta optimization event (audit copy).
function humanEvent(event) {
  switch (event) {
    case "PURCHASE": return "Purchase";
    case "INITIATE_CHECKOUT": return "Checkout";
    case "ADD_TO_CART": return "Add to Cart";
    case "VIEW_CONTENT": return "Landing Page View";
    case "LINK_CLICK": return "Link Click";
    default: return event;
  }
}
