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

/**
 * Compare two event names ignoring case and separators.
 *
 * Standard pixel event names come back PascalCase from Meta's /stats edge
 * ("Purchase", "AddToCart"), while our optimization_event is UPPER_SNAKE
 * ("PURCHASE", "ADD_TO_CART"). Normalize both to an alnum-uppercase key so they
 * compare. Lives here, not in the pixel service, because resolveOptimization
 * needs it and is pure by contract — no network, no Supabase.
 */
export function canonicalEvent(name) {
  return String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * The fields to clear when the optimization event changes.
 *
 * ⚠️ THE REVIEW CONFIRMATION IS AN ANSWER ABOUT ONE SPECIFIC EVENT. It records
 * that the owner looked at their pixel and said which of its events counts as,
 * say, a purchase. Change the campaign to optimise for signups and that answer
 * is about a question nobody is asking any more — but conversion_event_confirmed_at
 * survived the edit, so the launch gate stayed green and the plan pushed a
 * custom event chosen for the OLD target. The stamp and the pick both die with
 * the event they were made about; the gate then asks again, which is the point.
 *
 * Spread into any partial that writes optimization_event.
 */
export const CLEARED_ON_EVENT_CHANGE = Object.freeze({
  optimization_custom_event: null,
  conversion_event_confirmed_at: null,
});

/**
 * What each optimization event actually IS, and the trade-off that decides it.
 *
 * ⚠️ THE STRATEGIST'S MENU USED TO BE BARE ENUM NAMES — "events [SUBSCRIBE,
 * COMPLETE_REGISTRATION, LEAD]" and nothing more. With no stated difference
 * between them, position was one of the only signals the model had left, so the
 * list's ORDER was silently doing the choosing. Ordering it by signal quality
 * meant recommending the rarest event first; ordering it any other way just
 * moved the bias somewhere less defensible.
 *
 * The fix is not a better order, it is giving the model something to reason
 * from. `signal` is the real trade-off (closeness to revenue bought with
 * volume), and `volume` is what decides whether an event can clear Meta's
 * ~50-per-week learning bar at this business's budget. Both are facts about the
 * event, not instructions about which to pick — the judgment stays the LLM's.
 *
 * Keep an entry for EVERY event in OBJECTIVE_EVENTS; a test asserts that, so a
 * new option can never reach the strategist as a name with no meaning attached.
 */
export const EVENT_GUIDE = Object.freeze({
  // ── Sales ───────────────────────────────────────────────────────────────
  PURCHASE: { what: "a completed sale", signal: "strongest, closest to revenue", volume: "rarest" },
  INITIATE_CHECKOUT: { what: "checkout started but not finished", signal: "strong", volume: "a few times more than purchases" },
  ADD_TO_CART: { what: "a product added to the cart", signal: "moderate, intent without commitment", volume: "high" },
  VIEW_CONTENT: { what: "a product page viewed", signal: "weakest of the sales events", volume: "highest of the sales events" },
  // ── Leads ───────────────────────────────────────────────────────────────
  SUBSCRIBE: { what: "a paid subscription started", signal: "strongest, it is revenue", volume: "rarest" },
  COMPLETE_REGISTRATION: { what: "an account created or a free trial started", signal: "strong, the honest event for a signup-led business", volume: "moderate" },
  LEAD: { what: "contact details submitted, by form or message", signal: "moderate, a stated interest rather than a commitment", volume: "highest of the lead events" },
  // ── Traffic / Awareness / Engagement ────────────────────────────────────
  LANDING_PAGE_VIEWS: { what: "the page actually loaded, not just tapped", signal: "filters out accidental clicks", volume: "lower than link clicks", needs_pixel: true },
  LINK_CLICK: { what: "a tap on the ad", signal: "cheapest proof of interest, includes accidental taps", volume: "high" },
  POST_ENGAGEMENT: { what: "reactions, comments, shares and saves", signal: "social proof rather than intent", volume: "high" },
  THRUPLAY: { what: "a video watched through, or to 15 seconds", signal: "real video attention, not 3-second skims", volume: "video creative only" },
  REACH: { what: "as many different people as possible", signal: "presence, no intent at all", volume: "highest unique people per dollar" },
  IMPRESSIONS: { what: "the most times shown, repeats included", signal: "repetition, not people", volume: "highest raw delivery" },
  AD_RECALL_LIFT: { what: "people Meta judges likely to remember the ad two days later", signal: "the closest awareness gets to a real result", volume: "moderate" },
});

/**
 * Meta's own standard pixel events. Anything else a pixel sends is custom.
 *
 * ⚠️ LIVES IN LIB, NOT IN THE PIXEL SERVICE, because the pure planning code has
 * to make this distinction too. Reconstructing events from cached volumes loses
 * the `standard` flag the API response carried, and without a way to recover it
 * PageView reads as an unidentified custom event — one nobody is ever asked
 * about, so a mapping gate keyed off it can never be satisfied.
 */
export const STANDARD_EVENT_NAMES = Object.freeze([
  "PageView", "ViewContent", "Search", "AddToCart", "AddToWishlist",
  "InitiateCheckout", "AddPaymentInfo", "Purchase", "Lead", "CompleteRegistration",
  "Contact", "CustomizeProduct", "Donate", "FindLocation", "Schedule",
  "StartTrial", "SubmitApplication", "Subscribe",
]);

const STANDARD_BY_CANONICAL = new Set(STANDARD_EVENT_NAMES.map(canonicalEvent));

/** True for one of Meta's own event names, in any spelling. */
export function isStandardEventName(name) {
  return STANDARD_BY_CANONICAL.has(canonicalEvent(name));
}
