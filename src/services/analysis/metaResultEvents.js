/**
 * The identity of a campaign's "result", resolved from what it actually optimizes for.
 *
 * ⚠️ WHY THIS EXISTS. The analyzer used to count results by objective FAMILY alone: a
 * leads campaign counted the generic `lead` action, a sales campaign counted `purchase`.
 * That is only right when the ad set optimizes for the family's default event. Blot can
 * build a leads campaign optimizing for Schedule, Contact, Complete Registration, Start
 * Trial or a custom conversion — and every one of those reported ZERO results, because
 * nothing looked for the event the campaign was actually buying. A campaign judged on an
 * event it never optimized for produces a confident verdict about a number that does not
 * describe it, and the recommendation that follows is worse than no recommendation.
 *
 * The ad set already tells us: `promoted_object.custom_event_type` (surfaced as
 * `optimization.event_code` by summarizeOptimization). This module turns that enum into
 * the action rows Meta reports it under, so the result count follows the campaign.
 *
 * ⚠️ FIRST NON-ZERO, NEVER A SUM. Meta reports one conversion under several aliases at
 * once — a website lead shows up as `lead`, `offsite_conversion.fb_pixel_lead` AND
 * `onsite_web_lead` (verified against the live API, 2026-08-26). Summing them triples the
 * count. The aliases are the same event seen from different angles, so we take the first
 * one that reports anything.
 */

// Meta's `custom_event_type` enum → the base action name it reports under. The enum and
// the action name agree for almost everything, so the exceptions are what matter:
// INITIATED_CHECKOUT (enum, past tense) is reported as `initiate_checkout`.
const EVENT_CODE_TO_ACTION = {
  PURCHASE: "purchase",
  LEAD: "lead",
  COMPLETE_REGISTRATION: "complete_registration",
  ADD_TO_CART: "add_to_cart",
  ADD_TO_WISHLIST: "add_to_wishlist",
  ADD_PAYMENT_INFO: "add_payment_info",
  INITIATED_CHECKOUT: "initiate_checkout", // ⚠️ enum ≠ action name
  INITIATE_CHECKOUT: "initiate_checkout", // accept the action-shaped spelling too
  SEARCH: "search",
  VIEW_CONTENT: "view_content",
  CONTACT: "contact",
  SCHEDULE: "schedule",
  START_TRIAL: "start_trial",
  SUBMIT_APPLICATION: "submit_application",
  SUBSCRIBE: "subscribe",
  DONATE: "donate",
  FIND_LOCATION: "find_location",
  CUSTOMIZE_PRODUCT: "customize_product",
  LISTING_INTERACTION: "listing_interaction",
  LANDING_PAGE_VIEW: "landing_page_view",
  LINK_CLICK: "link_click",
  // OTHER and a bare custom_conversion_id carry no standard action row — deliberately
  // absent so resolution returns null and the caller says "unknown" instead of guessing.
};

// Extra aliases that don't follow the mechanical pattern below.
const EXTRA_ALIASES = {
  // Instant-form leads never touch the website pixel, so they report ONLY here.
  lead: ["onsite_conversion.lead_grouped"],
  // Meta's cross-device purchase aggregate.
  purchase: ["omni_purchase"],
};

/** Every action_type Meta might report this event under, most specific label first. */
export function actionAliasesFor(actionName) {
  if (!actionName) return [];
  return [
    actionName,
    `offsite_conversion.fb_pixel_${actionName}`,
    `onsite_web_${actionName}`,
    `omni_${actionName}`,
    ...(EXTRA_ALIASES[actionName] || []),
  ];
}

/**
 * The base action name for a Meta `custom_event_type`, or null when it has no standard row.
 *
 * Accepts the humanized LABEL as well as the raw enum ("Complete Registration" alongside
 * COMPLETE_REGISTRATION). summarizeOptimization derives that label with a pure
 * underscore→space transform, so reversing it is exact — and it matters because the label
 * (`conversion_event`) survives in places the raw code (`event_code`) does not. Without
 * this, an ad set that surfaced only the label left the result pointed at the objective
 * family's default while the sheet displayed a different event name beside it.
 */
export function actionForEventCode(eventCode) {
  if (!eventCode) return null;
  const key = String(eventCode).trim().toUpperCase().replace(/[\s-]+/g, "_");
  return EVENT_CODE_TO_ACTION[key] || null;
}

/**
 * Count one event in a Meta `actions` array. Returns null — NOT 0 — when the event has no
 * row at all, because "Meta never reported this" and "Meta reported zero" lead to opposite
 * words on screen. Only the caller knows which of those is safe to flatten.
 */
export function countEventInActions(actions, actionName, window = null) {
  if (!Array.isArray(actions) || !actionName) return null;
  let sawRow = false;
  for (const alias of actionAliasesFor(actionName)) {
    const row = actions.find((a) => a?.action_type === alias);
    if (!row) continue;
    /**
     * ⚠️ WITH A WINDOW, A ROW THAT LACKS THE KEY IS NOT A ZERO. Meta omits the key entirely when a
     * basis has no conversions — on the live campaign, `lead` carried `7d_click` and no `1d_view`
     * at all, because every lead came from a click. Reading that absence as 0 is right for the
     * VIEW side and wrong for the CLICK side, so the row only counts as "seen" when the key exists.
     */
    if (window) {
      const raw = row[window];
      if (raw === undefined || raw === null) continue;
      sawRow = true;
      const n = parseInt(raw, 10);
      if (Number.isFinite(n) && n > 0) return n;
      continue;
    }
    sawRow = true;
    const n = parseInt(row.value, 10);
    if (Number.isFinite(n) && n > 0) return n; // first non-zero wins; aliases overlap
  }
  return sawRow ? 0 : null;
}

/**
 * Compact map of every standard conversion event this row actually reported, keyed by base
 * action name. Only non-null entries are included, so the fact sheet stays small and an
 * absent key means "Meta reported no row for it" rather than a measured zero.
 *
 * This is what lets the result count follow ANY optimization event without threading the
 * event code down through every fetch and summarize call.
 */
export function standardEventCounts(actions, window = null) {
  if (!Array.isArray(actions) || !actions.length) return null;
  const out = {};
  for (const actionName of new Set(Object.values(EVENT_CODE_TO_ACTION))) {
    const n = countEventInActions(actions, actionName, window);
    if (n != null) out[actionName] = n;
  }
  return Object.keys(out).length ? out : null;
}

