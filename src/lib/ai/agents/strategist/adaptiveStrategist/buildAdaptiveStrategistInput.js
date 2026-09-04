/**
 * buildAdaptiveStrategistInput — assemble runAdaptiveStrategist's inputs
 * (builderInput + economics) from the strategist working_draft + context.
 *
 * builderInput is the EXACT shape routeObjective / buildSalesPlan / buildLeadsPlan
 * consume. It MUST mirror how the live deterministic path sources these values
 * (sharedHelpers.fusedEmitPlanDocument args + composePrefilled audience
 * resolution) — otherwise a SALES choice would route to buildSalesPlan with a
 * different input and diverge from the golden-locked structure. Sourcing here is
 * kept 1:1 with that path on purpose.
 *
 * Pure: no I/O, no Date — inputs are already loaded into context.
 */

import { effectiveLeadValueCents } from "../campaignMode";
import { resolveRevenuePerOrder } from "@/lib/ads/business/resolveRevenuePerOrder";
import { recommendLeadConversionLocation } from "@/lib/ads/business/recommendLeadConversionLocation";
import { fallbackGeo } from "@/lib/ads/business/marketProfile";

const DEFAULT_CONTRIBUTION_BUFFER_PCT = 0.30;
const DEFAULT_DURATION_DAYS = 14;

/**
 * Resolve customer_list_audiences the same way composePrefilled does:
 * cold_prospecting / no choice → null; otherwise look the row up by id and
 * lift past_customers + lookalike ids. Money-critical: a wrong id here means a
 * missing past-customer exclusion downstream.
 */
function resolveCustomerListAudiences(customerListChoice, audiences) {
  if (!customerListChoice || customerListChoice === "cold_prospecting") return null;
  const row = (audiences || []).find((a) => a.id === customerListChoice);
  if (!row) return null;
  return {
    past_customers_audience_id: row.past_customers_audience_id || row.id,
    value_based_audience_id: row.value_based_audience_id || null,
    lookalike_audience_id: row.lookalike_audience_id || null,
    lookalike_source: row.lookalike_source || null,
    lookalike_countries: row.lookalike_countries || [],
    list_name: row.name || row.list_name || "Customers",
  };
}

/**
 * @param {{ workingDraft: Object, contextSnapshot: Object }} args
 * @returns {{ builderInput: Object, economics: Object }}
 */
export function buildAdaptiveStrategistInput({ workingDraft, contextSnapshot }) {
  const ui = workingDraft?.user_inputs || {};
  const cs = contextSnapshot || {};
  const budgetIntent = ui.budget_intent || {};

  const product = ui.product_id_choice
    ? (cs.business?.products || []).find(
        (p) => p.id === ui.product_id_choice || p.shopify_product_id === ui.product_id_choice,
      ) || null
    : null;

  // AOV cascade (override → aov_cents → price_cents) via the shared resolver,
  // so every plan path resolves per-order revenue the same way. The override is
  // a raw cents number here (user_inputs); wrap it in the {cents} shape.
  const aovCents = resolveRevenuePerOrder({
    override: ui.aov_override_cents != null ? { cents: ui.aov_override_cents } : null,
    product,
    // Subscriptions only — see resolveRevenuePerOrder. Must match the value
    // composePrefilled resolves, or the strategist reasons about a different
    // break-even than the plan it produces.
    statedLtvCents: cs.business?.economics?.ltv_cents ?? null,
  })?.cents ?? null;

  let marginPct = null;
  if (ui.margin_override_pct != null) marginPct = ui.margin_override_pct;
  else if (product?.margin_pct != null && product.margin_pct > 0) marginPct = product.margin_pct;

  // Objective-agnostic "value per conversion": a product business values a
  // conversion at AOV; a service/lead-gen business values it at the lead value
  // (deal value × close rate). The LLM picks the objective AFTER this; whichever
  // builder runs reads product_focus.price_cents as that conversion's value
  // (buildSalesPlan = AOV, buildLeadsPlan = lead value).
  const leadValueCents = effectiveLeadValueCents(workingDraft);
  const valuePerConversionCents = aovCents ?? leadValueCents;

  // Lead capture destination for the product/business (used by the recommendation
  // and by every objective's builder as the landing page).
  const landingPageUrl =
    ui.landing_page_url ||
    product?.landing_page_url ||
    product?.url ||
    cs.business?.url ||
    cs.business?.source_url ||
    null;

  // Lead delivery surface — Blot's reasoned call (WEBSITE vs INSTANT_FORM),
  // weighing pixel + landing-page availability, overridable by the user in the
  // review tab. Was a bare `pixel ? WEBSITE : INSTANT_FORM` inference; now it
  // carries a rationale and prefers the path the advertiser can actually own.
  const pixelId = ui.pixel_id_choice || cs.meta?.pixel_id || null;
  const pageId = ui.page_id_choice || cs.meta?.page_id || null;
  const leadLocationOverride = ui.conversion_location_choice || null;
  const leadRec = recommendLeadConversionLocation({ hasPixel: !!pixelId, hasLandingPage: !!landingPageUrl });
  const conversionLocation = leadLocationOverride || leadRec.location;
  const conversionLocationRationale = leadLocationOverride ? null : leadRec.rationale;

  const period = budgetIntent.period || "daily";
  const isLifetime = period === "lifetime" || period === "total";
  const budget = {
    period: isLifetime ? "lifetime" : "daily",
    daily_budget_cents: isLifetime ? null : (budgetIntent.amount_cents || 0),
    lifetime_budget_cents: isLifetime ? (budgetIntent.amount_cents || 0) : null,
  };

  const builderInput = {
    brand_name: cs.business?.name || "Campaign",
    product_focus: {
      product_id: product?.id || ui.product_id_choice || null,
      // For LEADS the "offer" has no product row; fall back to the business name.
      name: product?.name || cs.business?.name || "Offer",
      // The conversion's value: AOV for products, lead value for services.
      price_cents: product?.price_cents ?? valuePerConversionCents ?? null,
      margin_percent: marginPct,
      // aov_cents kept separate from price_cents so buildSalesPlan's revenue
      // cascade can prefer basket AOV when present (matches new-caller contract).
      aov_cents: product?.aov_cents ?? null,
      // Drives the funnel-shape facts the strategist reasons over when picking
      // the objective, and the LTV step of the revenue cascade. Null for a
      // LEADS "offer" with no product row.
      product_type: product?.product_type ?? null,
    },
    // ⚠️ NOT "US". An unset geo used to hand the strategist a fabricated
    // American market, so its whole reasoning chain — competitors, CPM
    // expectations, seasonality — ran against a country nobody had chosen.
    // Fall back to what the business actually told us (its saved market, then
    // its address), and to NOTHING when we genuinely do not know. The
    // deterministic geo pass-through still decides what gets bought; this only
    // governs what the model is told.
    geo: ui.geo_intent || fallbackGeo(cs),
    budget,
    schedule: {
      start_date: budgetIntent.start_date || null,
      end_date: budgetIntent.end_date || null,
      duration_days: budgetIntent.duration_days || DEFAULT_DURATION_DAYS,
    },
    // The strategist's DECIDED ad count (Blot owns it, like duration). Null when
    // not decided → the builder's legacy default. buildSalesPlan honors it,
    // bounded only by readability.
    ad_count: ui.agreed_ad_count ?? null,
    // Cost-per-sale posture (from the user's stated goal) → bid strategy in
    // buildSalesPlan's bidStrategy playbook. Null → automatic (the default).
    bid_posture: ui.bid_posture ?? null,
    pixel_id: pixelId,
    customer_list_audiences: resolveCustomerListAudiences(ui.customer_list_choice, cs.meta?.audiences),
    cohort: cs.business?.cohort || null,
    contribution_buffer_pct: DEFAULT_CONTRIBUTION_BUFFER_PCT,
    // Destination for upper-funnel objectives (Traffic) + the WEBSITE lead form.
    // Ignored by buildSalesPlan.
    landing_page_url: landingPageUrl,
    // LEADS builder fields — ignored by buildSalesPlan, read by buildLeadsPlan.
    // Assembled up front because the LLM picks the objective downstream.
    conversion_location: conversionLocation,
    conversion_location_rationale: conversionLocationRationale,
    page_id: pageId,
    has_crm_quality_signal: ui.has_crm_quality_signal ?? false,
  };

  const economics = {
    valuePerConversionCents,
    marginPercent: marginPct,
    contributionBufferPct: DEFAULT_CONTRIBUTION_BUFFER_PCT,
  };

  return { builderInput, economics };
}
