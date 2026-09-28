/**
 * buildLeadsPlan — produces plan_data sections for OUTCOME_LEADS campaigns.
 *
 * Target state on Meta: ADVANTAGE_PLUS_LEADS.
 *
 * Two conversion-location variants supported in V1:
 *   - INSTANT_FORM (Meta native lead form) → optimization_goal LEAD_GENERATION,
 *     promoted_object { page_id }, no pixel needed.
 *   - WEBSITE (lead event fires on landing page) → optimization_goal
 *     OFFSITE_CONVERSIONS, promoted_object { pixel_id, custom_event_type: "LEAD" }.
 *
 * Not yet supported: MESSAGING (Messenger/WhatsApp), CALL (phone ads).
 *
 * Key differences from Sales:
 *   - No event cascade. Optimization event is always LEAD (or INSTANT_FORM).
 *   - No "Purchase" concept — target_cpl replaces target_cpa semantically,
 *     but the math is identical (aov × margin × (1 - buffer)).
 *   - Retention ad set rarely justified for Leads — one-time lead submission,
 *     not a repeat-purchase business. Our existing gates handle this: cohort
 *     repeat_rate is almost always low for Leads-optimized products, so
 *     computeAdSetCount naturally picks 1 ad set. No extra logic needed.
 *   - Quality Lead optimization (CRM-fed) supported as an optional variant
 *     when user has `has_crm_quality_signal: true`. Default is standard LEAD.
 */

import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { calculateMinBudgetForLearning } from "@/lib/ads/business/mathHelpers";
import { resolveAdSetCount, splitDailyBudgetByCount } from "@/lib/ads/business/computeAdSetCount";
import { PLAN_VERSION, ADVANTAGE_STATE_BY_OBJECTIVE, AD_SET_ROLE } from "./planDataSchema";
import { buildAdSet } from "./helpers/buildAdSet";
import { buildProspectingTargeting, buildRetentionTargeting } from "./helpers/buildTargeting";
import { buildAdSetName } from "./naming";
import { legalOptimizationEvent } from "./resolveOptimization";
import { formatMoney } from "@/lib/utils/money";

/**
 * @typedef {"INSTANT_FORM" | "WEBSITE"} LeadsConversionLocation
 */

/**
 * @typedef {Object} BuildLeadsPlanInput
 * @property {string} brand_name
 * @property {Object} product_focus — { product_id, name, price_cents, margin_percent, image_url?, landing_page_url? }
 *   For Leads, price_cents represents the lead's expected revenue contribution
 *   (deal size × close rate) and margin_percent is the gross margin on that.
 * @property {Object} geo
 * @property {Object} budget
 * @property {Object} schedule
 * @property {LeadsConversionLocation} conversion_location
 * @property {string|null} pixel_id — Required for WEBSITE variant.
 * @property {string|null} page_id — Required for INSTANT_FORM variant.
 * @property {boolean} [has_crm_quality_signal] — When true, use QUALITY_LEAD
 *   optimization (requires CRM-fed offline conversions).
 * @property {Object|null} customer_list_audiences
 * @property {Object|null} cohort
 * @property {number} [contribution_buffer_pct]
 */

/**
 * @param {BuildLeadsPlanInput} input
 * @returns {{ campaign, ad_sets, economics, audit }}
 */
export function buildLeadsPlan(input) {
  const {
    // The account currency, so persisted explanation strings are not in dollars.
    currency = "USD",
    brand_name,
    product_focus,
    geo,
    budget,
    schedule,
    conversion_location,
    pixel_id,
    page_id,
    has_crm_quality_signal = false,
    customer_list_audiences,
    cohort,
    contribution_buffer_pct = 0.30,
    // What a result is expected to cost (planGoal.js). Sizes the budget math when present.
    expected_cost_per_result_cents = null,
    // Strategist's structure choice (merged by runAdaptiveStrategist). Undefined
    // on the deterministic path → falls back to the gate tree (golden-stable).
    structure_approach = null,
    // Blot's reason for the WEBSITE vs INSTANT_FORM call (recommendLeadConversionLocation).
    conversion_location_rationale = null,
    // The strategist's chosen pixel event. LEAD for a classic form fill,
    // COMPLETE_REGISTRATION for an account signup, SUBSCRIBE for a paid
    // subscription start. All three are OFFSITE_CONVERSIONS optimization on
    // the same promoted_object shape; only custom_event_type differs.
    // Ignored for INSTANT_FORM, which has no pixel event at all.
    conversion_event = null,
  } = input;

  if (!["INSTANT_FORM", "WEBSITE"].includes(conversion_location)) {
    throw new Error(`Unsupported conversion_location "${conversion_location}". Phase 4 V1 supports INSTANT_FORM and WEBSITE.`);
  }

  const auditEntries = [];

  // The plan is a PROPOSAL — a missing pixel (WEBSITE) or page (INSTANT_FORM) is
  // NOT a build-time error. It's confirmed at review (mirrors pixel pinning) and
  // enforced by the pre-launch gates (checkPixel / checkFacebookPageSelected)
  // before push. Building anyway lets the leads plan use the adaptive path
  // instead of throwing and silently falling back to the legacy engine.
  const pending_requirement =
    conversion_location === "WEBSITE" && !pixel_id
      ? "pixel"
      : conversion_location === "INSTANT_FORM" && !page_id
        ? "facebook_page"
        : null;
  auditEntries.push({
    key: "lead_conversion_location",
    inputs: { has_pixel: !!pixel_id, has_page: !!page_id },
    output: { conversion_location, pending_requirement },
    reason_code: conversion_location === "WEBSITE" ? "website_lead_form" : "instant_form",
    explanation:
      conversion_location_rationale ||
      (conversion_location === "WEBSITE"
        ? "Capturing leads on your site via the pixel LEAD event."
        : "Capturing leads with Meta's native Instant Form."),
  });

  // ─ Economics (same math as Sales; target_cpa = target_cpl semantically) ─
  const target_cpa_cents = computeTargetCpa(
    product_focus.price_cents,
    product_focus.margin_percent,
    contribution_buffer_pct,
  );
  auditEntries.push({
    key: "target_cpa_cents",
    inputs: {
      aov_cents: product_focus.price_cents,
      margin_percent: product_focus.margin_percent,
      buffer_pct: contribution_buffer_pct,
    },
    output: target_cpa_cents,
    reason_code: "cpl_from_lead_value",
    explanation: `Target cost per lead is ${formatMoney(target_cpa_cents, currency, { precision: "exact" })} — ${Math.round((1 - contribution_buffer_pct) * 100)}% of the expected lead value.`,
  });

  // ⚠️ EVERYTHING BELOW IS SIZED ON WHAT A LEAD IS EXPECTED TO COST (planGoal.js, handed in by the
  // strategy), because that is what the budget buys. The learning floor, weekly results and ad
  // counts used to be sized on the margin-derived target above, which on a leads plan is a per-SALE
  // figure and on Blot's own plan was half the market price, so it promised twice the volume.
  const sizing_cost_cents = expected_cost_per_result_cents > 0 ? expected_cost_per_result_cents : target_cpa_cents;
  auditEntries.push({
    key: "sizing_cost_cents",
    inputs: { expected_cost_per_result_cents: expected_cost_per_result_cents ?? null, target_cpa_cents },
    output: sizing_cost_cents,
    reason_code: expected_cost_per_result_cents > 0 ? "expected_cost" : "target_fallback",
    explanation: `Budget and ad counts are sized on ${formatMoney(sizing_cost_cents, currency, { precision: "exact" })} per lead.`,
  });

  const min_daily_budget_cents = calculateMinBudgetForLearning(sizing_cost_cents, 50);
  const daily_budget_cents = budget.period === "daily"
    ? budget.daily_budget_cents
    : Math.round((budget.lifetime_budget_cents || 0) / (schedule.duration_days || 1));
  const projected_weekly_conversions = sizing_cost_cents > 0
    ? Math.floor((daily_budget_cents * 7) / sizing_cost_cents)
    : 0;

  // ─ Ad set count ─────────────────────────────────────────────────────────
  // Unified model (same as Sales): strategist's structure_approach owns the
  // worth-it judgment; resolveAdSetCount clamps on audience + budget. Falls back
  // to the deterministic gate tree when no strategist input (golden-stable).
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
    explanation: leadsAdSetCountExplanation(adSetCount, cohort, daily_budget_cents, currency),
  });

  // ─ Optimization goal + event ────────────────────────────────────────────
  const optimization_goal = computeLeadsOptimizationGoal(conversion_location, has_crm_quality_signal);
  const optimization_event = resolveLeadsEvent(conversion_location, conversion_event);
  auditEntries.push({
    key: "optimization_goal",
    inputs: { conversion_location, has_crm_quality_signal, conversion_event: optimization_event },
    output: optimization_goal,
    reason_code: optimization_goal === "QUALITY_LEAD" ? "crm_quality_signal_available" : "standard_lead",
    explanation: optimization_goal === "QUALITY_LEAD"
      ? "Optimizing on CRM-qualified leads via offline conversions. Higher signal quality at slight volume trade-off."
      : (conversion_location === "INSTANT_FORM"
          ? "Optimizing on instant form submissions — native Meta flow, lowest friction for mobile users."
          : `${leadsEventLabel(optimization_event)} Higher-intent signal than form fills.`),
  });

  // ─ Budget split ─────────────────────────────────────────────────────────
  const split = splitDailyBudgetByCount(daily_budget_cents, effectiveCount);

  // ─ Build ad sets ────────────────────────────────────────────────────────
  const ad_sets = [];
  ad_sets.push(buildAdSet({
    role: AD_SET_ROLE.PROSPECTING,
    budget_split_pct: effectiveCount === 2 ? 75 : 100,
    campaign_daily_budget_cents: daily_budget_cents,
    optimization_goal,
    optimization_event,
    targeting_core: buildProspectingTargeting({ geo, audiences: customer_list_audiences }),
    advantage_audience: 1,
    target_cpa_cents: sizing_cost_cents,
  }));

  if (effectiveCount === 2) {
    ad_sets.push(buildAdSet({
      role: AD_SET_ROLE.RETENTION,
      budget_split_pct: 25,
      campaign_daily_budget_cents: daily_budget_cents,
      optimization_goal,
      optimization_event,
      targeting_core: buildRetentionTargeting({ geo, audiences: customer_list_audiences }),
      advantage_audience: 0,
      target_cpa_cents: sizing_cost_cents,
    }));
  }
  // Named the way push names them, from what each ad set now is.
  for (const adSet of ad_sets) adSet.name = buildAdSetName(adSet, { planData: { objective: "OUTCOME_LEADS" } });

  auditEntries.push({
    key: "ads_per_ad_set",
    inputs: { prospecting_spend: split.prospecting, retention_spend: split.retention, sizing_cost_cents },
    output: {
      prospecting: ad_sets[0].ads_per_ad_set,
      retention: ad_sets[1]?.ads_per_ad_set || null,
    },
    reason_code: "budget_signal_tier",
    explanation: `Prospecting gets ${ad_sets[0].ads_per_ad_set} ads at ${formatMoney(split.prospecting, currency, { precision: "whole" })}/day.${ad_sets[1] ? ` Retention gets ${ad_sets[1].ads_per_ad_set} at ${formatMoney(split.retention, currency, { precision: "whole" })}/day.` : ""}`,
  });

  // ─ Campaign ─────────────────────────────────────────────────────────────
  const campaign = {
    name: `${brand_name} — ${product_focus.name}`,
    objective: "OUTCOME_LEADS",
    buying_type: "AUCTION",
    bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    budget_period: budget.period,
    daily_budget_cents: budget.period === "daily" ? daily_budget_cents : null,
    lifetime_budget_cents: budget.period === "lifetime" ? budget.lifetime_budget_cents : null,
    schedule: {
      start_date: schedule.start_date,
      end_date: schedule.end_date,
      duration_days: schedule.duration_days,
    },
    expected_advantage_state: ADVANTAGE_STATE_BY_OBJECTIVE.OUTCOME_LEADS,
    promoted_object: buildLeadsPromotedObject(conversion_location, pixel_id, page_id, optimization_event),
  };

  // Leads value a conversion at the expected LEAD VALUE (deal × close rate),
  // carried in product_focus.price_cents — that's the break-even base here.
  // There's no product basket for a lead, so aov_cents (true basket) is null.
  const economics = {
    price_cents: product_focus.price_cents ?? null,
    aov_cents: null,
    revenue_per_order_cents: product_focus.price_cents,
    revenue_source: "product_price",
    margin_percent: product_focus.margin_percent,
    target_cpa_cents,
    min_daily_budget_cents,
    projected_weekly_conversions,
    expected_cpa_cents: null,
    contribution_buffer_pct,
    aov_provenance: { source: "product_price" },
  };

  // Echo the resolved lead destination on the structure so the reshape
  // (structureToProposedPlan → llmPlanToPlanData) can persist it on plan_data.
  // Without this the WEBSITE-vs-INSTANT_FORM decision is computed here and then
  // lost, and every adaptive leads plan falls back to the INSTANT_FORM default.
  return { campaign, ad_sets, economics, conversion_location, audit: { entries: auditEntries } };
}

function computeLeadsOptimizationGoal(conversionLocation, hasCrmQualitySignal) {
  if (hasCrmQualitySignal) return "QUALITY_LEAD";
  if (conversionLocation === "INSTANT_FORM") return "LEAD_GENERATION";
  return "OFFSITE_CONVERSIONS";
}

/**
 * Resolve the pixel event this Leads campaign optimizes on.
 *
 * Instant forms have no pixel event — Meta counts the native submission — so
 * the field stays LEAD there for schema stability regardless of what was
 * chosen. Anything unrecognised falls back to LEAD rather than throwing: an
 * unknown event would be rejected by Meta at push, and silently degrading to
 * the safe default beats failing a plan the user already approved.
 */
function resolveLeadsEvent(conversionLocation, conversionEvent) {
  if (conversionLocation === "INSTANT_FORM") return "LEAD";
  // legalOptimizationEvent IS this clamp: legal for Leads, else the LEADS
  // default (LEAD). The local Set it replaced was a second copy of the list.
  return legalOptimizationEvent("LEADS", conversionEvent);
}

function leadsEventLabel(event) {
  if (event === "COMPLETE_REGISTRATION") return "Optimizing on the CompleteRegistration event firing when someone creates an account.";
  if (event === "SUBSCRIBE") return "Optimizing on the Subscribe event firing when someone starts a paid plan.";
  return "Optimizing on the LEAD event firing on your site.";
}

function buildLeadsPromotedObject(conversionLocation, pixel_id, page_id, optimization_event = "LEAD") {
  if (conversionLocation === "INSTANT_FORM") {
    return {
      pixel_id: null,
      custom_event_type: null,
      page_id: page_id || null,
      application_id: null,
      object_store_url: null,
    };
  }
  return {
    pixel_id: pixel_id || null,
    custom_event_type: optimization_event,
    page_id: null,
    application_id: null,
    object_store_url: null,
  };
}


// Covers the full resolveAdSetCount result (2-set, downgrade, strategist, and
// the deterministic 1-set reasons). Existing strings preserved for stability.
function leadsAdSetCountExplanation(decision, cohort, dailyBudget, currency = "USD") {
  if (decision.count === 2) {
    return `Your cohort supports re-engaging ${cohort?.size?.toLocaleString() || "?"} past leads. Dedicated retention ad set targets them directly.`;
  }
  if (decision.reason === "retention_no_audience") {
    return "Your cohort could support re-engaging past leads, but no past-leads audience is connected yet, so we're running prospecting only. Connect your lead list to unlock a dedicated retention ad set.";
  }
  if (decision.reason === "strategist_prospecting_only") {
    return "Running a single broad prospecting ad set — Advantage+ Audience finds the right people inside one ad set, and the budget stays focused on learning.";
  }
  return adSetCountExplanationSingle(decision, cohort, dailyBudget, currency);
}

function adSetCountExplanationSingle(decision, cohort, dailyBudget, currency = "USD") {
  switch (decision.reason) {
    case "no_cohort":
      return "No past-lead list connected. Running prospecting only.";
    case "small_cohort":
      return `Past-lead cohort is small (${cohort?.size?.toLocaleString() || 0}). Running prospecting only.`;
    case "low_repeat_rate":
      return `Past leads rarely re-engage (${Math.round((cohort?.repeat_rate || 0) * 100)}%). Retention ad set wouldn't pay back.`;
    case "low_match_quality":
      return "Match rate below 40% — list quality too low for a dedicated retention ad set.";
    case "budget_insufficient":
      return `Budget of ${formatMoney(dailyBudget, currency, { precision: "whole" })}/day can't sustain both ad sets through learning. Running prospecting only.`;
    default:
      return "Running a single prospecting ad set.";
  }
}
