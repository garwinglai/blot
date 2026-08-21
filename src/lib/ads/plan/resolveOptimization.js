/**
 * What a plan (and each of its ad sets) needs from Meta: optimization goal,
 * promoted object, destination type, lead form.
 *
 * ⚠️ WHY THIS IS ITS OWN MODULE, AND WHY IT MUST STAY THE ONLY COPY.
 *
 * This logic lived inside push.js, and because the review step could not reach
 * into a Meta-writing service, planNeedsPixel grew a second implementation whose
 * own comment said it "mirrors push.js resolveAdSetOptimization, the launch-time
 * authority". Two hand-synced answers to "what does this ad set need" is not a
 * tidiness problem, it is a bug generator: whatever the mirror forgets, review
 * passes and launch rejects.
 *
 * It cost a real launch. Dogfooded 2026-08-17, a Lolliday plan cleared every
 * pre-launch check and then died mid-push on `Ad set "Prospecting — Atlanta"
 * runs an Instant Form but has no form yet` — a condition knowable at review,
 * checked only at launch, because the mirror never modelled lead forms. The
 * owner's experience is a launch that fails, rather than a review that tells
 * them what to finish.
 *
 * So the resolver moved DOWN to lib, where both callers can reach it: push.js
 * calls it to build the Meta payload, and preLaunchChecks calls the exact same
 * function to find out, at review time, whether that payload could be built at
 * all. Review and launch cannot disagree because there is nothing left to sync.
 *
 * PURE ON PURPOSE — no network, no Supabase. That is what lets the review step
 * run it cheaply over every ad set before spending a single API call.
 *
 * Anything added here (a new objective, a new destination) is automatically
 * enforced at review. Adding a launch requirement anywhere ELSE re-creates the
 * split this module exists to end.
 */

import { getPlanLeadDestination } from "./planAccessors";
import { getAdSetDestination, getAdSetLeadFormId } from "./adSetAccessors";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { canonicalEvent } from "./optimizationEventLabels";

/**
 * Upper-funnel plan event → Meta optimization_goal. Mirrors goal_by_event in
 * buildUpperFunnelPlan (the builder already validity-clamped the event, e.g.
 * landing-page views without a pixel never reach here). `default` covers plans
 * built before the event was persisted.
 */
export const UPPER_FUNNEL_GOALS = {
  TRAFFIC: {
    LANDING_PAGE_VIEWS: "LANDING_PAGE_VIEWS", LINK_CLICK: "LINK_CLICKS",
    REACH: "REACH", IMPRESSIONS: "IMPRESSIONS", default: "LINK_CLICKS",
  },
  ENGAGEMENT: {
    POST_ENGAGEMENT: "POST_ENGAGEMENT", THRUPLAY: "THRUPLAY",
    REACH: "REACH", IMPRESSIONS: "IMPRESSIONS", default: "POST_ENGAGEMENT",
  },
  AWARENESS: {
    AD_RECALL_LIFT: "AD_RECALL_LIFT", REACH: "REACH",
    THRUPLAY: "THRUPLAY", IMPRESSIONS: "IMPRESSIONS", default: "REACH",
  },
};

/**
 * A launch requirement the owner can actually fix, raised where it is detected.
 *
 * ⚠️ THE `code` IS THE POINT. Both callers throw the same conditions, but they
 * need different things from them: push surfaces the message, review turns it
 * into a titled blocker with steps. String-matching an error message to tell
 * "no pixel" from "no form" is exactly the kind of coupling that rots, so the
 * reason travels as data.
 */
export class PlanSetupError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PlanSetupError";
    this.code = code;
  }
}

// Meta only accepts these custom_event_type values on a SALES
// (OFFSITE_CONVERSIONS) campaign. An ad set can carry a stale / incompatible
// event — e.g. LEAD, which the ad-set destination editor used to stamp on any
// "Website" ad set — and Meta rejects it at push ("This conversion event isn't
// available with the objective you selected"). Coerce anything off-list to the
// first valid candidate, then PURCHASE, so a SALES campaign can never push a
// non-sales conversion event regardless of how the plan got edited.
const SALES_CONVERSION_EVENTS = new Set(["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"]);
// Kept in lockstep with OBJECTIVE_EVENTS.SALES below — one list, asserted in tests.
function validSalesEvent(...candidates) {
  for (const c of candidates) if (SALES_CONVERSION_EVENTS.has(c)) return c;
  return "PURCHASE";
}

// The LEADS twin of the above. A signup-led campaign optimizes on
// CompleteRegistration (account created / trial started) or Subscribe (paid
// plan started) rather than a form-fill LEAD, and that choice has to survive
// all the way to Meta — hardcoding LEAD here silently discarded the
// strategist's decision at the last step, which is the decide-once-passthrough
// invariant this file is built around. Anything off-list coerces to LEAD,
// which is always valid for the objective.
const LEADS_CONVERSION_EVENTS = new Set(["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"]);
function validLeadsEvent(...candidates) {
  for (const c of candidates) if (LEADS_CONVERSION_EVENTS.has(c)) return c;
  return "LEAD";
}

/**
 * The pixel conversion this plan is graded on, as Meta's promoted_object fields.
 *
 * ⚠️ META MATCHES THE EVENT NAME EXACTLY. A pixel whose buttons fire custom
 * events — "Lead | Try Free" — never satisfies a standard LEAD target, so a
 * campaign built that way optimises against something the pixel has never sent
 * and Meta bids blind. When the owner has picked one of their own events, ship
 * it as OTHER + custom_event_str (verified on the live API, v23.0: Meta stores
 * the string verbatim). Otherwise fall back to the standard enum.
 *
 * ⚠️ A PICKED EVENT THAT IS ONE OF META'S OWN SHIPS AS THE ENUM, NOT AS OTHER.
 * The picker lists whatever the pixel actually fires, and plenty of pixels fire
 * the standard names — so an owner could pick "CompleteRegistration" from their
 * own pixel and we would send custom_event_type OTHER with the name as a free
 * string, describing Meta's own event to Meta as if it were bespoke. It reads
 * fine in the plan and is the wrong target on the platform. Match against the
 * objective's legal enums by canonical name (case and separators ignored, so
 * "CompleteRegistration" meets "COMPLETE_REGISTRATION") and prefer the enum.
 *
 * @param {Object} source - plan or ad set carrying optimization_custom_event
 * @param {string} standardEvent - the standard enum to use when no custom pick
 * @param {string[]} legalStandardEvents - enums this objective may push
 */
function conversionTarget(source, standardEvent, legalStandardEvents = []) {
  const custom = source?.optimization_custom_event;
  if (typeof custom === "string" && custom.trim()) {
    const name = custom.trim();
    const asStandard = legalStandardEvents.find((e) => canonicalEvent(e) === canonicalEvent(name));
    if (asStandard) return { custom_event_type: asStandard };
    return { custom_event_type: "OTHER", custom_event_str: name };
  }
  return { custom_event_type: standardEvent };
}


/**
 * The optimization events an objective may actually push, in funnel order:
 * closest to revenue first, then the step-downs that trade signal for volume.
 *
 * ⚠️ THIS IS THE ONE LIST, AND IT EXISTS BECAUSE THERE WERE TWO. The ad-set
 * editor kept its own copy, and the two drifted: it offered Leads a single
 * option (Lead) while push had accepted CompleteRegistration and Subscribe for
 * months, and it offered Sales a "Link click" that validSalesEvent silently
 * coerced back to Purchase. A value that survives five layers of code still
 * dies at the menu a human picks from, so the menu reads from the same sets
 * push validates against — see optimizationEventOptions.
 */
/**
 * ⚠️ UPPER-FUNNEL USED TO OFFER TWO OPTIONS EACH, WHICH IS NOT WHAT META OFFERS.
 * Traffic, Awareness and Engagement each accept several delivery goals; showing
 * two made those objectives feel like a lesser version of Sales and Leads rather
 * than the same decision made at a different depth. Every value below maps to a
 * real Meta optimization_goal in UPPER_FUNNEL_GOALS above — an option that has
 * no mapping silently collapses to `default` at push, which is a menu that lies.
 *
 * Scoped to the website / feed ad sets Blot builds. Meta's messaging-only and
 * page-only goals (CONVERSATIONS, PAGE_LIKES, EVENT_RESPONSES) are deliberately
 * absent: they require a destination_type Blot does not set, so offering them
 * would push a combination Meta rejects.
 *
 * PROBED, NOT READ OFF THE DOCS. All twelve upper-funnel pairs were validated
 * against the live Marketing API (v25.0, 2026-08-21) with
 * execution_options: ['validate_only'] — 12/12 accepted. Re-run after any change
 * here: scripts/probeUpperFunnelGoals.mjs.
 */
const OBJECTIVE_EVENTS = {
  SALES: ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"],
  LEADS: ["SUBSCRIBE", "COMPLETE_REGISTRATION", "LEAD"],
  TRAFFIC: ["LANDING_PAGE_VIEWS", "LINK_CLICK", "REACH", "IMPRESSIONS"],
  AWARENESS: ["AD_RECALL_LIFT", "REACH", "THRUPLAY", "IMPRESSIONS"],
  ENGAGEMENT: ["POST_ENGAGEMENT", "THRUPLAY", "REACH", "IMPRESSIONS"],
};

/**
 * What an objective falls back to when the plan names nothing. Deliberately NOT
 * `options[0]`: the lists are ordered by signal quality, and the safe default is
 * the one Meta can always deliver — a brand new pixel has no Subscribes to
 * optimise toward, so a Leads plan starts on LEAD, not on the top of the list.
 */
const OBJECTIVE_DEFAULT_EVENT = {
  SALES: "PURCHASE",
  LEADS: "LEAD",
  TRAFFIC: "LINK_CLICK",
  AWARENESS: "REACH",
  ENGAGEMENT: "POST_ENGAGEMENT",
};

/** Accepts either form — "LEADS" or "OUTCOME_LEADS". */
function objectiveKey(objective) {
  return normalizeToBlotObjective(objective);
}

/**
 * The Meta optimization_goal an upper-funnel event resolves to, or null for the
 * conversion objectives (which promote a pixel event instead of a delivery goal).
 *
 * ⚠️ EXPORTED SO buildUpperFunnelPlan STOPS KEEPING ITS OWN goal_by_event. That
 * second map is what decided whether the STRATEGIST could choose an event at all:
 * anything missing from it fell through to the objective's default_event, so a
 * plan asking for Reach on a Traffic campaign came back as link clicks with no
 * error. Expanding the editor menu without this would have produced options a
 * human could pick and Blot could not.
 */
export function metaGoalForEvent(objective, event) {
  const map = UPPER_FUNNEL_GOALS[objectiveKey(objective)];
  if (!map) return null;
  return map[event] || map.default;
}

/** Events this objective may push that need a pixel to fire at all. */
export const PIXEL_BACKED_EVENTS = Object.freeze(["LANDING_PAGE_VIEWS"]);

/** Every optimization event this objective can legally push, in funnel order. */
export function optimizationEventOptions(objective) {
  return OBJECTIVE_EVENTS[objectiveKey(objective)] || ["LINK_CLICK"];
}

/**
 * The event this objective will actually be graded on.
 *
 * ⚠️ A PLAN CAN CARRY A STALE EVENT FROM A DIFFERENT OBJECTIVE. Flip a Sales
 * plan to Leads and `optimization_event` may still read PURCHASE, so trusting it
 * blindly would check a leads campaign against a purchase. Trust it only when it
 * is legal here — which is what lets a deliberate CompleteRegistration through
 * while a leftover PURCHASE still falls back to LEAD.
 */
export function legalOptimizationEvent(objective, event) {
  return optimizationEventOptions(objective).includes(event)
    ? event
    : defaultOptimizationEvent(objective);
}

/**
 * The signup event already on an ad set, clamped to something Leads can push.
 *
 * ⚠️ THIS AND buildLeadsPlan EACH KEPT THEIR OWN ["LEAD", "COMPLETE_REGISTRATION",
 * "SUBSCRIBE"] — a seventh and eighth copy of a list that already exists above.
 * Both were doing exactly what legalOptimizationEvent does: keep the event when
 * it is legal for Leads, otherwise fall back to LEAD. Hand-kept membership sets
 * are how COMPLETE_REGISTRATION stayed missing from the ad-set menu for months
 * after push had started accepting it.
 *
 * Lives here rather than in optimizationEventLabels because that module is
 * imported BY this one (canonicalEvent), so reaching back the other way would
 * close a cycle.
 *
 * Used by the conversion-location transforms, which rebuild promoted_object from
 * scratch and would otherwise reset a CompleteRegistration campaign to a generic
 * form fill every time the user toggled Instant Form and back.
 */
export function preservedLeadsEvent(adSet) {
  const current = adSet?.optimization_event || adSet?.promoted_object?.custom_event_type || null;
  return legalOptimizationEvent("LEADS", current);
}

/**
 * True when the objective optimises toward a pixel conversion the OWNER picks.
 * Sales and Leads do; Traffic / Awareness / Engagement have no pixel conversion
 * to get wrong, so they can safely take a computed default.
 */
export function isConversionObjective(objective) {
  const key = objectiveKey(objective);
  return key === "SALES" || key === "LEADS";
}

/**
 * Which conversion event survives a structure rebuild.
 *
 * ⚠️ A REBUILD MAY NOT PICK THE CONVERSION EVENT. buildCampaignStructure returns
 * an event for every objective (LEADS → "LEAD", SALES → "PURCHASE"). Fine at
 * build time; wrong on an OBJECTIVE CHANGE, which regenerates the structure
 * right after buildObjectiveUpdate deliberately nulled the event so the owner
 * would see an unchecked row and choose. Preferring the rebuilt value refilled
 * it with a default they never picked — the silent default arriving by a second
 * door, on the chat path only, so the UI asked and chat quietly decided.
 *
 * ⚠️ THIS ONCE EXEMPTED UPPER-FUNNEL, letting a rebuild hand Traffic / Awareness
 * / Engagement a goal on the grounds that they have no pixel conversion to get
 * wrong. They don't — but they do have a real choice (link clicks and landing
 * page views buy different traffic), and exempting them made those objectives
 * re-check a row the objective change had just cleared. The plan's own value
 * wins for every objective now, INCLUDING a deliberate null; push falls back to
 * the objective's default only if a plan reaches it having never been asked.
 */
export function mergedAdSetEvent(objective, rebuiltEvent, planEvent) {
  return planEvent ?? null;
}

/** The event to assume when a plan names none. Never guesses above the funnel. */
export function defaultOptimizationEvent(objective) {
  return OBJECTIVE_DEFAULT_EVENT[objectiveKey(objective)] || "LINK_CLICK";
}

/** Map Blot objective to Meta optimization_goal + promoted_object + destination_type. */
export function resolveOptimization(planData, pixelId, pageId = null) {
  /**
   * ⚠️ NORMALISE, DO NOT COMPARE RAW. The plan stores Blot form ("SALES") but an
   * edit path once wrote Meta form ("OUTCOME_SALES") straight through, and a
   * bare === matched no branch — so the plan fell to the upper-funnel default
   * and a Sales campaign would have pushed as link clicks with no promoted
   * object. One row in production carried exactly that. Readers here are
   * deliberately tolerant of both spellings; the writer stays canonical.
   */
  const obj = normalizeToBlotObjective(planData.objective);
  const event = planData.optimization_event || "PURCHASE";
  if (obj === "SALES") {
    if (!pixelId) {
      throw new PlanSetupError("pixel_missing_sales", "SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    }
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      promotedObject: { pixel_id: pixelId, ...conversionTarget(planData, validSalesEvent(planData.optimization_event), OBJECTIVE_EVENTS.SALES) },
    };
  }
  if (obj === "LEADS") {
    // Two paths, keyed off the plan's lead destination (Campaign-setup editor).
    // INSTANT_FORM runs Meta's native in-ad form: LEAD_GENERATION optimization,
    // the Page as promoted_object, destination_type ON_AD, no pixel needed.
    // WEBSITE fires the LEAD event on the landing page and needs a pixel.
    if (getPlanLeadDestination(planData) === "INSTANT_FORM") {
      if (!pageId) {
        throw new PlanSetupError("page_missing", "Instant Form lead ads need a Facebook Page. Connect a Page before pushing.");
      }
      return {
        optimizationGoal: "LEAD_GENERATION", billingEvent: "IMPRESSIONS",
        promotedObject: { page_id: pageId }, destinationType: "ON_AD",
      };
    }
    if (!pixelId) {
      throw new PlanSetupError("pixel_missing_leads", "Website lead ads require a Meta pixel. Connect a pixel, or switch this campaign to an Instant Form.");
    }
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      promotedObject: {
        pixel_id: pixelId,
        ...conversionTarget(planData, validLeadsEvent(planData.optimization_event), OBJECTIVE_EVENTS.LEADS),
      },
      destinationType: "WEBSITE",
    };
  }
  // Upper-funnel: honor the event the plan chose (decide-once-passthrough) —
  // a Traffic plan optimized for landing-page views must not silently push as
  // plain link clicks.
  const upperFunnel = UPPER_FUNNEL_GOALS[obj];
  if (upperFunnel) {
    return { optimizationGoal: upperFunnel[event] || upperFunnel.default, billingEvent: "IMPRESSIONS", promotedObject: null };
  }
  return { optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS", promotedObject: null };
}

/**
 * Per-ad-set optimization resolver — the ad-set-scoped twin of
 * resolveOptimization. Keys off THIS ad set's destination (getAdSetDestination),
 * so one ad set can run an Instant Form while another runs a website URL in the
 * same Leads campaign. Also returns the ad set's lead form id (INSTANT_FORM
 * path) and per-ad-set landing URL.
 *
 * INVARIANT: an ad set that overrides nothing resolves IDENTICALLY to the
 * plan-level resolveOptimization — so a single consolidated ad set (the default)
 * produces byte-identical Meta output to today. Validation (needs pixel / page /
 * form) runs per ad set, since a mixed plan can need different things per set.
 *
 * @returns {{ optimizationGoal, billingEvent, promotedObject, destinationType, leadFormId, landingUrl }}
 */
export function resolveAdSetOptimization(planData, adSet, { pixelId = null, pageId = null } = {}) {
  const obj = normalizeToBlotObjective(planData.objective);
  const label = adSet?.name || adSet?.role || "this ad set";

  if (obj === "SALES") {
    if (!pixelId) {
      throw new PlanSetupError("pixel_missing_sales", "SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    }
    // SALES conversion event can vary per ad set (buildSalesPlan cascades
    // PURCHASE→ATC on a thin ad set). Honor the ad set's own event, else plan —
    // but only if it's a valid sales event, so a stale LEAD (or any non-sales
    // value) falls back instead of getting rejected by Meta at push.
    const event = validSalesEvent(adSet?.optimization_event, planData.optimization_event);
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      // An ad set may name its OWN custom event; else the plan's. Same precedence
      // as the standard enum above, so the pick survives to the last layer.
      promotedObject: { pixel_id: pixelId, ...conversionTarget(adSet?.optimization_custom_event ? adSet : planData, event, OBJECTIVE_EVENTS.SALES) },
      destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }

  if (obj === "LEADS") {
    const dest = getAdSetDestination(planData, adSet);
    if (dest === "INSTANT_FORM") {
      if (!pageId) {
        throw new PlanSetupError("page_missing", `Ad set "${label}" runs an Instant Form but no Facebook Page is connected. Connect a Page before pushing.`);
      }
      const leadFormId = getAdSetLeadFormId(planData, adSet);
      if (!leadFormId) {
        throw new PlanSetupError("lead_form_missing", `Ad set "${label}" runs an Instant Form but has no form yet. Finish the form on the Creatives tab, then push.`);
      }
      return {
        optimizationGoal: "LEAD_GENERATION", billingEvent: "IMPRESSIONS",
        promotedObject: { page_id: pageId }, destinationType: "ON_AD",
        leadFormId, landingUrl: null,
      };
    }
    if (!pixelId) {
      throw new PlanSetupError("pixel_missing_leads", `Ad set "${label}" runs website leads but no Meta pixel is connected. Connect a pixel, or switch this ad set to an Instant Form.`);
    }
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      // Ad set first, then plan — same precedence as the SALES branch above, so
      // a mixed plan can run one ad set on signups and another on form fills.
      promotedObject: {
        pixel_id: pixelId,
        ...conversionTarget(
          adSet?.optimization_custom_event ? adSet : planData,
          validLeadsEvent(adSet?.optimization_event, planData.optimization_event),
          OBJECTIVE_EVENTS.LEADS,
        ),
      },
      destinationType: "WEBSITE",
      leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }

  // Upper-funnel: honor the ad set's event, else the plan's (decide-once-passthrough).
  const event = adSet?.optimization_event || planData.optimization_event || "PURCHASE";
  const upperFunnel = UPPER_FUNNEL_GOALS[obj];
  if (upperFunnel) {
    return {
      optimizationGoal: upperFunnel[event] || upperFunnel.default, billingEvent: "IMPRESSIONS",
      promotedObject: null, destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
    };
  }
  return {
    optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS",
    promotedObject: null, destinationType: undefined, leadFormId: null, landingUrl: adSet?.landing_url || null,
  };
}
