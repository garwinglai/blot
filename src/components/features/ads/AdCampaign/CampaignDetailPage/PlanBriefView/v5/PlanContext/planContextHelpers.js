// Pure helpers shared by the Summary context block's editors. v5 plan_data
// carries up to three parallel ad-set structures (v4 flat, first-wave v5,
// strategist-v5 nested); region edits have to fan across all of them so the
// downstream consumers stay consistent. Customer-list extraction is moved
// here so the row can render before the swap endpoint exists.

import { toDailyCents } from "@/lib/utils/budget";
import { getPlanProduct, getPlanProductName } from "@/lib/ads/plan/planAccessors";

// Canonical lead-destination reader — the one truth push + the brief share.
export { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";

// Pure ad-set transforms moved to a shared lib so the chat edit path can reuse
// the exact same writes as these brief editors. Re-exported here so the editor
// import sites stay unchanged.
export {
  fanOutAdSets,
  buildRegionUpdate,
  buildAdvantageAudienceUpdate,
  buildOptimizationEventUpdate,
  buildObjectiveUpdate,
  buildBudgetLevelUpdate,
  buildBidStrategyUpdate,
  buildTrackingParamsUpdate,
  buildTextPlacementUpdate,
  buildIdentityUpdate,
  buildDestinationUpdate,
  buildAudienceUpdate,
  pickCurrentCountry,
} from "@/lib/ads/plan/planEditTransforms";

/**
 * Resolve the product context the Summary's Product row renders.
 *
 * Identity (name, price, margin, landing) comes from the canonical
 * `product_focus` object (planAccessors). AOV is a plan-level economics
 * concept (basket value), distinct from the product's unit price, so it walks
 * economics → snapshot → product row → brand kit. The product row is the
 * authoritative price/AOV/margin source when the plan references it by id/name.
 */
export function pickProductContext({ planData, vm, brandKit, products }) {
  const pd = planData || {};
  const focus = getPlanProduct(pd) || {};
  const focusName = getPlanProductName(pd);
  const business = brandKit?.business || {};

  const productRow = findProductRow(products, focus.product_id || null, focus.name || focusName || null);

  const name = focus.name
    ?? focusName
    ?? productRow?.title
    ?? pd.campaign_name
    ?? null;

  const priceCents = focus.price_cents
    ?? pd.price_cents
    ?? pd.source_inputs_snapshot?.price_cents
    ?? productRow?.price_cents
    ?? null;

  const aovCents = vm?.economics?.aovCents
    ?? pd.economics?.aov_cents
    ?? pd.aov_cents
    ?? pd.source_inputs_snapshot?.aov_cents
    ?? productRow?.aov_cents
    ?? brandKit?.aov_cents
    ?? business?.aov_cents_override
    ?? business?.aov_cents_computed
    ?? null;

  const marginPercent = focus.margin_percent
    ?? vm?.economics?.marginPercent
    ?? pd.economics?.margin_percent
    ?? pd.margin_percent
    ?? pd.source_inputs_snapshot?.margin_percent
    ?? productRow?.margin_percent
    ?? brandKit?.profit_margin_percent
    ?? business?.profit_margin_percent
    ?? null;

  return { name, priceCents, aovCents, marginPercent };
}

function findProductRow(products, productId, name) {
  if (!Array.isArray(products) || products.length === 0) return null;
  if (productId) {
    // Matches either id deliberately — see the note in planAccessors.getPlanLandingUrl. Reading
    // stored history leniently is safe; minting an id from a fallback is what was not.
    const byId = products.find((p) => p.dbId === productId || p.id === productId);
    if (byId) return byId;
  }
  if (name) {
    const lowered = name.trim().toLowerCase();
    const byName = products.find((p) => p?.title && p.title.trim().toLowerCase() === lowered);
    if (byName) return byName;
  }
  return null;
}

/**
 * Resolve daily budget + duration for the Summary's Budget + Schedule rows.
 *
 * v5 plans store `daily_budget_cents` at the top level of plan_data, while
 * the v4 view-model reads it from `pd.campaign.daily_budget_cents`. On v5
 * plans `pd.campaign` is empty so vm.dailyCents falls to null — even though
 * the value exists. This walks both paths and falls back to recomputing
 * from a lifetime budget when neither daily field is set.
 */
export function pickBudgetContext({ planData, vm }) {
  const pd = planData || {};
  const durationDays = vm?.durationDays
    ?? pd.schedule?.duration_days
    ?? null;

  const dailyCents = (vm?.dailyCents != null && vm.dailyCents > 0 ? vm.dailyCents : null)
    ?? (pd.daily_budget_cents != null && pd.daily_budget_cents > 0 ? pd.daily_budget_cents : null)
    ?? (pd.budget_cents && pd.budget_period
        ? toDailyCents(pd.budget_cents, pd.budget_period, durationDays || 14)
        : null);

  return { dailyCents: dailyCents || null, durationDays };
}
