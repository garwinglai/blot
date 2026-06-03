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

  // AOV cascade — identical order to sharedHelpers: override → aov_cents → price_cents.
  let aovCents = null;
  if (ui.aov_override_cents != null) aovCents = ui.aov_override_cents;
  else if (product?.aov_cents != null && product.aov_cents > 0) aovCents = product.aov_cents;
  else if (product?.price_cents != null && product.price_cents > 0) aovCents = product.price_cents;

  let marginPct = null;
  if (ui.margin_override_pct != null) marginPct = ui.margin_override_pct;
  else if (product?.margin_pct != null && product.margin_pct > 0) marginPct = product.margin_pct;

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
      name: product?.name || "Product",
      price_cents: product?.price_cents ?? aovCents ?? null,
      margin_percent: marginPct,
      // aov_cents kept separate from price_cents so buildSalesPlan's revenue
      // cascade can prefer basket AOV when present (matches new-caller contract).
      aov_cents: product?.aov_cents ?? null,
    },
    geo: ui.geo_intent || { country: "US", states: [] },
    budget,
    schedule: {
      start_date: budgetIntent.start_date || null,
      end_date: budgetIntent.end_date || null,
      duration_days: budgetIntent.duration_days || DEFAULT_DURATION_DAYS,
    },
    pixel_id: ui.pixel_id_choice || cs.meta?.pixel_id || null,
    customer_list_audiences: resolveCustomerListAudiences(ui.customer_list_choice, cs.meta?.audiences),
    cohort: cs.business?.cohort || null,
    contribution_buffer_pct: DEFAULT_CONTRIBUTION_BUFFER_PCT,
  };

  const economics = {
    valuePerConversionCents: aovCents,
    marginPercent: marginPct,
    contributionBufferPct: DEFAULT_CONTRIBUTION_BUFFER_PCT,
  };

  return { builderInput, economics };
}
