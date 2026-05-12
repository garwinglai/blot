/**
 * Derive optimization-event recommendations from a pixel's 28-day event volumes.
 *
 * The strategist needs to pick which optimization event to use for a SALES
 * campaign. PURCHASE is the strongest revenue signal but requires enough
 * pixel volume for Meta's algorithm to optimize on it (Meta's documented
 * threshold: ~50 events per ad set per 7 days).
 *
 * Cascading recommendation logic:
 *   1. PURCHASE      ≥ 10 events / 28d → recommended (closest to revenue)
 *   2. INITIATE_CHECKOUT ≥ 10 events / 28d → recommended (purchase-intent proxy)
 *   3. ADD_TO_CART   ≥ 25 events / 28d → recommended (volume scales)
 *   4. VIEW_CONTENT  ≥ 50 events / 28d → recommended (LP_VIEW fallback)
 *   5. nothing meets threshold → no recommendation; strategist must defer
 *
 * Thresholds are conservative — below them, Meta CAN optimize but signal
 * is too thin for stable delivery. Above them, optimization works.
 *
 * Pure function. No I/O.
 *
 * @param {Object | null} eventVolumes28d - shape: { PageView, ViewContent, AddToCart, InitiateCheckout, Purchase, ... }
 * @returns {{
 *   available_events_with_volume: Array<{ event: string, events_28d: number, sufficient: boolean }>,
 *   recommended_event: string | null,
 *   recommended_reason: string,
 * } | null}
 */

const EVENT_HIERARCHY = [
  { event: "PURCHASE", volume_key: "Purchase", min_threshold: 10, name: "Purchase" },
  { event: "INITIATE_CHECKOUT", volume_key: "InitiateCheckout", min_threshold: 10, name: "Initiate Checkout" },
  { event: "ADD_TO_CART", volume_key: "AddToCart", min_threshold: 25, name: "Add to Cart" },
  { event: "VIEW_CONTENT", volume_key: "ViewContent", min_threshold: 50, name: "View Content" },
];

export function derivePixelOptimizationOptions(eventVolumes28d) {
  if (!eventVolumes28d || typeof eventVolumes28d !== "object") return null;

  const available = EVENT_HIERARCHY.map(({ event, volume_key, min_threshold }) => {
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
    return {
      available_events_with_volume: available,
      recommended_event: null,
      recommended_reason: highest && highest.events_28d > 0
        ? `No event meets the ≥10 events/28d minimum. Highest volume: ${highest.event} with ${highest.events_28d} events. Pixel needs more traffic before purchase-tier optimization will be stable.`
        : "No pixel events fired in last 28 days. Pixel may be misconfigured or site has low traffic.",
    };
  }

  return {
    available_events_with_volume: available,
    recommended_event: recommended.event,
    recommended_reason: `${recommended.event} has ${recommended.events_28d} events in last 28d (above ${EVENT_HIERARCHY.find((e) => e.event === recommended.event).min_threshold} minimum). Highest event in hierarchy with sufficient volume — closest to revenue Meta can stably optimize on.`,
  };
}
