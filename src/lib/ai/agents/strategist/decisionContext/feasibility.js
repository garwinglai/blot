/**
 * Build the `feasibility` block of decision_context.
 *
 * Answers "what's mathematically possible given current state?" Specifically:
 *   - Per optimization event: how many ad sets can the user's daily budget
 *     sustain above Meta's learning floor?
 *   - Is ASC available (requires catalog)?
 *   - Is a retention ad set viable (requires audience ≥1000 confirmed)?
 *   - Is lookalike seeding possible (requires audience ≥100 confirmed)?
 *   - Is exclusion useable (always yes when audience picked)?
 *
 * EVERY projection number labels its source layer so the strategist can
 * articulate honestly: "$45 floor based on past Meta history" vs "$45 based
 * on AI estimate".
 *
 * Pure synchronous read — projection comes pre-computed in budgetRecommendation.
 */

import { calculateMinBudgetForLearning } from "@/lib/ads/business/mathHelpers";
import { canSeedAudience, canUseRetention, META_MIN_AUDIENCE_FOR_RETENTION } from "@/lib/audiences/state";
import { PROJECTION_SOURCES, normalizeProjectionSource, sourceConfidence } from "./sources";

const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;
// Re-exported for callers that build user-facing copy (e.g. recommendation.js
// restraint reasons). Source of truth lives in @/lib/audiences/state.
const MIN_AUDIENCE_FOR_RETENTION = META_MIN_AUDIENCE_FOR_RETENTION;

// Funnel ratios used to derive cost-per-IC from cost-per-PURCHASE etc. when
// past-data layer doesn't have per-event history. These are conservative
// industry medians (eng commerce DTC) — used only as fallback derivation.
// Source: WordStream + Meta-published case study aggregates 2024-2025.
const FALLBACK_FUNNEL_RATIOS = Object.freeze({
  // ratio = downstream_cost / upstream_cost (how much an upstream event
  // "costs" relative to downstream). Lower = cheaper signal.
  PURCHASE_TO_IC: 0.55,        // IC costs ~55% of Purchase
  PURCHASE_TO_ATC: 0.30,        // ATC costs ~30% of Purchase
  PURCHASE_TO_VIEW: 0.10,        // VIEW costs ~10% of Purchase
});

/**
 * @param {Object} args
 * @param {Object} args.currentState - from currentState.js
 * @param {Object} args.budgetRecommendation - from computeBudgetRecommendation
 * @returns {Object} feasibility block
 */
export function buildFeasibility({ currentState, budgetRecommendation }) {
  const targetCpa = currentState?.product?.target_cpa_cents || null;
  const userDaily = currentState?.budget_intent?.stated_daily_cents || null;

  // ── Sustainable ad set counts per optimization event ─────────────────
  // For each event, compute (cost_per_event × 50 / 7) = min_daily_per_adset.
  // Then count = floor(userDaily / min_daily). Source-label every number.
  const eventsWithVolume = currentState?.pixel?.events_28d || {};
  const sustainable = {};

  // PURCHASE — anchor uses budgetRecommendation.projected_cpa_cents (the cascade output)
  const purchaseProjection = pickProjectionForEvent(budgetRecommendation, "PURCHASE");
  sustainable.PURCHASE = computeSustainableForEvent({
    event: "PURCHASE",
    projection: purchaseProjection,
    userDaily,
    targetCpa,
    eventVolume28d: Number(eventsWithVolume.Purchase) || 0,
  });

  // INITIATE_CHECKOUT — derive cost from PURCHASE × ratio when no IC-specific projection
  const icProjection = pickProjectionForEvent(budgetRecommendation, "INITIATE_CHECKOUT")
    || deriveDownstreamProjection(purchaseProjection, FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_IC);
  sustainable.INITIATE_CHECKOUT = computeSustainableForEvent({
    event: "INITIATE_CHECKOUT",
    projection: icProjection,
    userDaily,
    targetCpa: targetCpa != null ? Math.round(targetCpa * FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_IC) : null,
    eventVolume28d: Number(eventsWithVolume.InitiateCheckout) || 0,
  });

  // ADD_TO_CART
  const atcProjection = pickProjectionForEvent(budgetRecommendation, "ADD_TO_CART")
    || deriveDownstreamProjection(purchaseProjection, FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_ATC);
  sustainable.ADD_TO_CART = computeSustainableForEvent({
    event: "ADD_TO_CART",
    projection: atcProjection,
    userDaily,
    targetCpa: targetCpa != null ? Math.round(targetCpa * FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_ATC) : null,
    eventVolume28d: Number(eventsWithVolume.AddToCart) || 0,
  });

  // VIEW_CONTENT
  const viewProjection = pickProjectionForEvent(budgetRecommendation, "VIEW_CONTENT")
    || deriveDownstreamProjection(purchaseProjection, FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_VIEW);
  sustainable.VIEW_CONTENT = computeSustainableForEvent({
    event: "VIEW_CONTENT",
    projection: viewProjection,
    userDaily,
    targetCpa: targetCpa != null ? Math.round(targetCpa * FALLBACK_FUNNEL_RATIOS.PURCHASE_TO_VIEW) : null,
    eventVolume28d: Number(eventsWithVolume.ViewContent) || 0,
  });

  // ── Capability flags ─────────────────────────────────────────────────
  const ascAvailable = !!currentState?.catalog?.has_catalog && !!currentState?.catalog?.catalog_id;

  // Audience capability is now driven by Meta's authoritative signals via
  // the shared helpers. We reconstruct a row-shaped object so the helpers
  // can read delivery_status / operation_status / is_floor / match_count.
  // Legacy rows where Meta signals are still null fall back to the old
  // match_count gates inside the helpers themselves.
  const audienceListShape = currentState?.audience
    ? {
        status: "uploaded",
        meta_match_count: currentState.audience.meta_match_count,
        meta_delivery_status: currentState.audience.meta_delivery_status,
        meta_operation_status: currentState.audience.meta_operation_status,
        meta_match_count_is_floor: !!currentState.audience.is_approximate,
        past_customers_audience_id: "present",
      }
    : null;
  const audienceChosen = !!currentState?.audience?.customer_list_choice
    && currentState.audience.customer_list_choice !== "cold_prospecting";
  const exclusionUseable = audienceChosen;
  // Seeding an Advantage+ Audience and exclusion both ride on the same
  // delivery_status gate. Field name preserved for plan_data / LLM context
  // stability — see the user's decision to keep field names on the rename.
  const lookalikeSeedable = audienceChosen && canSeedAudience(audienceListShape);
  const retentionAdSetViable = audienceChosen && canUseRetention(audienceListShape);

  return {
    sustainable_ad_set_counts: sustainable,
    asc_available: ascAvailable,
    retention_ad_set_viable: retentionAdSetViable,
    lookalike_seedable: lookalikeSeedable,
    exclusion_useable: exclusionUseable,
  };
}

/**
 * Pick the projection for a given event from budgetRecommendation. Today the
 * cascade only produces a projection for the canonical PURCHASE event; other
 * events are derived. When per-event projection layers ship later, this picks
 * them up automatically.
 */
function pickProjectionForEvent(rec, event) {
  if (!rec) return null;
  // Today: budgetRecommendation projects for PURCHASE (the only event the
  // cascade currently models). Non-PURCHASE events return null and we derive
  // via funnel ratios below.
  if (event !== "PURCHASE") return null;
  if (rec.projected_cpa_cents == null) return null;
  return {
    cost_per_event_cents: rec.projected_cpa_cents,
    range: rec.projected_cpa_range_cents || null,
    source: normalizeProjectionSource(rec.projected_source) || PROJECTION_SOURCES.LAYER_3_FUNNEL_ESTIMATOR,
    confidence: rec.projected_confidence || null,
  };
}

/**
 * Derive a downstream-event projection from PURCHASE projection × funnel ratio.
 * Marks the source as derived from PURCHASE so the strategist knows it's
 * less precise than a direct measurement would be.
 */
function deriveDownstreamProjection(purchaseProjection, ratio) {
  if (!purchaseProjection || purchaseProjection.cost_per_event_cents == null) return null;
  const cost = Math.round(purchaseProjection.cost_per_event_cents * ratio);
  const range = purchaseProjection.range
    ? {
        low: Math.round(purchaseProjection.range.low * ratio),
        mid: Math.round((purchaseProjection.range.mid || purchaseProjection.range.low) * ratio),
        high: Math.round(purchaseProjection.range.high * ratio),
      }
    : null;
  return {
    cost_per_event_cents: cost,
    range,
    source: purchaseProjection.source,         // tracks back to original layer
    confidence: "low",                         // derived ratio, not measured
    derived_from: "PURCHASE × industry funnel ratio",
  };
}

/**
 * Compute sustainable ad set count for one optimization event.
 *
 * @returns {{
 *   count: number,
 *   min_daily_cents: number | null,
 *   derivation: string,
 *   cost_per_event_used_cents: number | null,
 *   cost_per_event_source: string | null,
 *   cost_per_event_confidence: string | null,
 *   cost_per_event_range: [number, number] | null,
 *   pixel_event_volume_28d: number,
 *   pixel_volume_sufficient: boolean,
 * }}
 */
function computeSustainableForEvent({ event, projection, userDaily, targetCpa, eventVolume28d }) {
  if (!projection || projection.cost_per_event_cents == null || !targetCpa || !userDaily) {
    return {
      count: 0,
      min_daily_cents: null,
      derivation: null,
      cost_per_event_used_cents: projection?.cost_per_event_cents ?? null,
      cost_per_event_source: projection?.source ?? null,
      cost_per_event_confidence: projection?.confidence ?? null,
      cost_per_event_range: projection?.range
        ? [projection.range.low, projection.range.high]
        : null,
      pixel_event_volume_28d: eventVolume28d,
      pixel_volume_sufficient: eventVolume28d >= 10,
    };
  }
  // Use the higher of (target_cpa for the event) and (projected cost). The
  // floor must accommodate both — Meta needs 50 events/week regardless of
  // whether your aspirational CPA matches your projected CPA.
  const costForFloor = Math.max(projection.cost_per_event_cents, targetCpa);
  const minDaily = calculateMinBudgetForLearning(costForFloor, LEARNING_EVENTS, 1.0);
  const count = minDaily > 0 ? Math.floor(userDaily / minDaily) : 0;
  return {
    count,
    min_daily_cents: minDaily,
    derivation: `cost_per_event × ${LEARNING_EVENTS} / ${LEARNING_DAYS}`,
    cost_per_event_used_cents: costForFloor,
    cost_per_event_source: projection.source,
    cost_per_event_confidence: projection.confidence || sourceConfidence(projection.source),
    cost_per_event_range: projection.range
      ? [projection.range.low, projection.range.high]
      : null,
    pixel_event_volume_28d: eventVolume28d,
    pixel_volume_sufficient: eventVolume28d >= 10,
  };
}
