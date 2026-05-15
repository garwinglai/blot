/**
 * Sanity check: each ad_set's optimization_event must have non-zero pixel
 * event volume in the last 28 days.
 *
 * Why hard reject (not warning): Meta cannot optimize on an event with zero
 * historical volume. The campaign would launch but never exit learning.
 *
 * The LLM should pick optimization_event from
 * decision_context.recommendation.primary_path.optimization_event, which is
 * already volume-aware. This check catches the case where the LLM ignored
 * that and picked PURCHASE on a zero-purchase pixel.
 */

const VOLUME_KEY_BY_EVENT = Object.freeze({
  PURCHASE: "Purchase",
  INITIATE_CHECKOUT: "InitiateCheckout",
  ADD_TO_CART: "AddToCart",
  VIEW_CONTENT: "ViewContent",
  LEAD: "Lead",
});

export function checkPixelEventExists(plan, ctx) {
  const errors = [];
  const events28d = ctx?.decision_context?.current_state?.pixel?.events_28d || {};
  const recommendedEvent = ctx?.decision_context?.recommendation?.primary_path?.optimization_event || null;

  if (!Array.isArray(plan?.campaigns)) return { passed: true, errors };

  plan.campaigns.forEach((campaign, ci) => {
    (campaign.ad_sets || []).forEach((adset, ai) => {
      const event = adset.optimization_event;
      // LEAD lives in promoted_object.custom_event_type, not the standard event-name set;
      // we don't gate on it here (no pixel volume key for it).
      if (event === "LEAD") return;
      const volumeKey = VOLUME_KEY_BY_EVENT[event];
      if (!volumeKey) return; // unknown event — let Zod / push.js catch it
      const volume = Number(events28d[volumeKey]) || 0;
      if (volume === 0) {
        // Respect the math layer's decision: if the ad set's event matches
        // decisionContext.recommendation.primary_path.optimization_event,
        // the recommendation layer already picked this event KNOWING the
        // volume was thin (last-resort fallback in recommendation.js when
        // no event has both sufficient budget AND volume). Rejecting here
        // would put the user in a stuck state — math says "ship", sanity
        // says "no". When that's the case, the campaign launches with thin
        // signal and the recommendations card surfaces an INFO note about
        // pixel maturity instead.
        if (event === recommendedEvent) return;
        errors.push({
          path: `campaigns[${ci}].ad_sets[${ai}].optimization_event`,
          severity: "blocker",
          message: `Ad set "${adset.name}" requests ${event} optimization but pixel has 0 ${event} events in last 28 days. Meta cannot optimize on a non-existent signal.`,
          suggested_value: recommendedEvent,
          suggested_value_reason: recommendedEvent
            ? `Use decision_context.recommendation.primary_path.optimization_event = ${recommendedEvent} (the highest-tier event with sufficient pixel volume).`
            : "No event has sufficient volume; surface attention warning to user about pixel maturity.",
        });
      }
    });
  });

  return { passed: errors.length === 0, errors };
}
