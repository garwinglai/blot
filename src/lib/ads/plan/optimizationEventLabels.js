// Plain-English labels for an ad set's optimization / conversion event, shared
// by the surfaces that show it (the ad-set card, campaign brief). Meta keeps the
// event per ad set, so these read a single event value.

/** Row label by objective: Sales picks a conversion event, upper-funnel a goal. */
export function optimizationRowLabel(metaObjective) {
  // Leads now picks between Lead, CompleteRegistration and Subscribe, so it's
  // a conversion-event choice too, not a fixed goal.
  if (metaObjective === "OUTCOME_SALES" || metaObjective === "OUTCOME_LEADS") return "Conversion event";
  return "Optimization goal";
}

/** Pixel events a Leads campaign may optimize on. Mirrors guardrails/legalOptions. */
export const LEADS_PIXEL_EVENTS = Object.freeze(["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"]);

/**
 * Read the signup event already on an ad set, defaulting to LEAD.
 *
 * Used by the conversion-location transforms, which rebuild promoted_object
 * from scratch and would otherwise reset a CompleteRegistration campaign to a
 * generic form fill every time the user toggled Instant Form and back.
 */
export function preservedLeadsEvent(adSet) {
  const current = adSet?.optimization_event || adSet?.promoted_object?.custom_event_type || null;
  return LEADS_PIXEL_EVENTS.includes(current) ? current : "LEAD";
}

/** Map a raw Meta event/goal enum to a readable label. */
export function labelEvent(event) {
  if (event === "PURCHASE") return "Purchase";
  if (event === "ADD_TO_CART") return "Add to cart";
  if (event === "INITIATE_CHECKOUT") return "Initiate checkout";
  if (event === "VIEW_CONTENT") return "View content";
  if (event === "LEAD") return "Lead";
  if (event === "COMPLETE_REGISTRATION") return "Signup";
  if (event === "SUBSCRIBE") return "Subscription start";
  if (event === "QUALITY_LEAD") return "Quality lead";
  if (event === "INSTALL") return "App install";
  if (event === "LINK_CLICK") return "Link click";
  // Upper-funnel optimization goals (Traffic / Awareness / Engagement).
  if (event === "LANDING_PAGE_VIEWS") return "Landing page views";
  if (event === "THRUPLAY") return "ThruPlay (video)";
  if (event === "REACH") return "Reach";
  if (event === "IMPRESSIONS") return "Impressions";
  if (event === "AD_RECALL_LIFT") return "Ad recall";
  if (event === "POST_ENGAGEMENT") return "Post engagement";
  return event || "—";
}
