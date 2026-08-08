/**
 * Derive optimization-event recommendations from a pixel's 28-day event volumes.
 *
 * The strategist needs to pick which optimization event to use. The strongest
 * event closest to revenue wins, but only if it has enough pixel volume for
 * Meta's algorithm to optimize on it (Meta's documented threshold: ~50 events
 * per ad set per 7 days).
 *
 * TWO hierarchies, because the events a checkout funnel fires and the events a
 * signup funnel fires do not overlap. Running the ecommerce ladder against a
 * signup-led business returned "no pixel events fired in last 28 days" even
 * when its registration event was firing hundreds of times a month, because
 * the ladder simply never looked at CompleteRegistration.
 *
 * Ecom ladder (checkout funnel):
 *   1. PURCHASE          ≥ 10 / 28d  (closest to revenue)
 *   2. INITIATE_CHECKOUT ≥ 10 / 28d  (purchase-intent proxy)
 *   3. ADD_TO_CART       ≥ 25 / 28d  (volume scales)
 *   4. VIEW_CONTENT      ≥ 50 / 28d  (LP_VIEW fallback)
 *
 * Signup ladder (registration funnel):
 *   1. SUBSCRIBE              ≥ 10 / 28d  (paid start, closest to revenue)
 *   2. COMPLETE_REGISTRATION  ≥ 25 / 28d  (account created / trial started)
 *   3. LEAD                   ≥ 25 / 28d  (form fill / demo request)
 *   4. VIEW_CONTENT           ≥ 50 / 28d  (shared fallback)
 *
 * Signup thresholds sit higher than their revenue-event equivalents on purpose:
 * a registration is a cheaper, noisier event, so it needs more of them before
 * the signal is worth optimizing against.
 *
 * Pure function. No I/O.
 *
 * @param {Object | null} eventVolumes28d - shape: { PageView, ViewContent, AddToCart, InitiateCheckout, Purchase, Lead, CompleteRegistration, Subscribe, ... }
 * @param {Object} [options]
 * @param {string} [options.funnelTaxonomyId] - selects the ladder; defaults to ecom
 * @returns {{
 *   available_events_with_volume: Array<{ event: string, events_28d: number, sufficient: boolean }>,
 *   recommended_event: string | null,
 *   recommended_reason: string,
 * } | null}
 */

import { SAAS_FUNNEL_TAXONOMY_ID } from "@/lib/ads/plan/v5/funnelTaxonomy.constants";

const ECOM_EVENT_HIERARCHY = [
  { event: "PURCHASE", volume_key: "Purchase", min_threshold: 10, name: "Purchase" },
  { event: "INITIATE_CHECKOUT", volume_key: "InitiateCheckout", min_threshold: 10, name: "Initiate Checkout" },
  { event: "ADD_TO_CART", volume_key: "AddToCart", min_threshold: 25, name: "Add to Cart" },
  { event: "VIEW_CONTENT", volume_key: "ViewContent", min_threshold: 50, name: "View Content" },
];

const SIGNUP_EVENT_HIERARCHY = [
  { event: "SUBSCRIBE", volume_key: "Subscribe", min_threshold: 10, name: "Subscribe" },
  { event: "COMPLETE_REGISTRATION", volume_key: "CompleteRegistration", min_threshold: 25, name: "Complete Registration" },
  { event: "LEAD", volume_key: "Lead", min_threshold: 25, name: "Lead" },
  { event: "VIEW_CONTENT", volume_key: "ViewContent", min_threshold: 50, name: "View Content" },
];

/** @deprecated Kept as the ecom ladder's old name for existing importers. */
export const EVENT_HIERARCHY = ECOM_EVENT_HIERARCHY;

export function derivePixelOptimizationOptions(eventVolumes28d, { funnelTaxonomyId } = {}) {
  if (!eventVolumes28d || typeof eventVolumes28d !== "object") return null;

  const hierarchy = funnelTaxonomyId === SAAS_FUNNEL_TAXONOMY_ID
    ? SIGNUP_EVENT_HIERARCHY
    : ECOM_EVENT_HIERARCHY;

  const available = hierarchy.map(({ event, volume_key, min_threshold }) => {
    const count = Number(eventVolumes28d[volume_key]) || 0;
    return {
      event,
      events_28d: count,
      sufficient: count >= min_threshold,
    };
  });

  // Pick the FIRST event in the hierarchy that meets its threshold. Closer to
  // revenue wins when sufficient. If nothing meets threshold, recommended is
  // null — strategist will surface "pixel volume too low" in attention.
  const recommended = available.find((e) => e.sufficient);

  if (!recommended) {
    // No event has enough volume. Surface the highest-volume event as a
    // "best you have" signal but mark it insufficient.
    const highest = [...available].sort((a, b) => b.events_28d - a.events_28d)[0];
    const floor = Math.min(...hierarchy.map((h) => h.min_threshold));
    return {
      available_events_with_volume: available,
      recommended_event: null,
      recommended_reason: highest && highest.events_28d > 0
        ? `No event meets the ≥${floor} events/28d minimum. Highest volume: ${highest.event} with ${highest.events_28d} events. Pixel needs more traffic before top-tier optimization will be stable.`
        : "No pixel events fired in last 28 days. Pixel may be misconfigured or site has low traffic.",
    };
  }

  return {
    available_events_with_volume: available,
    recommended_event: recommended.event,
    recommended_reason: `${recommended.event} has ${recommended.events_28d} events in last 28d (above ${hierarchy.find((e) => e.event === recommended.event).min_threshold} minimum). Highest event in hierarchy with sufficient volume — closest to revenue Meta can stably optimize on.`,
  };
}
