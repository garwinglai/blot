/**
 * What a plan (and each of its ad sets) needs from Meta: optimization goal,
 * promoted object, destination type, lead form.
 *
 * ⚠️ THE ONLY COPY. push.js calls this to build the Meta payload, and
 * preLaunchChecks calls the exact same function at review time to find out
 * whether that payload could be built at all. A second implementation of
 * "what does this ad set need" is how review passes and launch rejects.
 *
 * PURE ON PURPOSE — no network, no Supabase. That's what lets review run it
 * cheaply over every ad set before spending a single API call.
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
// (OFFSITE_CONVERSIONS) campaign. An ad set can carry a stale or incompatible
// event, and Meta rejects it at push ("This conversion event isn't available
// with the objective you selected"). Coerce anything off-list to the first
// valid candidate, then PURCHASE, so a SALES campaign can never push a
// non-sales conversion event regardless of how the plan got edited.
const SALES_CONVERSION_EVENTS = new Set(["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"]);
// Kept in lockstep with OBJECTIVE_EVENTS.SALES below — one list, asserted in tests.
function validSalesEvent(...candidates) {
  for (const c of candidates) if (SALES_CONVERSION_EVENTS.has(c)) return c;
  return "PURCHASE";
}

// The LEADS twin of the above. A signup-led campaign may optimize on
// CompleteRegistration (account created / trial started) or Subscribe (paid
// plan started) rather than a form-fill LEAD — that choice has to survive all
// the way to Meta (decide-once-passthrough). Anything off-list coerces to
// LEAD, which is always valid for the objective.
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
 * ⚠️ The one list — the ad-set editor's menu reads from this same set (see
 * optimizationEventOptions) rather than keeping its own copy, so what a human
 * can pick and what push validates never drift apart.
 */
/**
 * ⚠️ Every value below must map to a real Meta optimization_goal in
 * UPPER_FUNNEL_GOALS above — an option with no mapping silently collapses to
 * `default` at push, which is a menu that lies.
 *
 * Scoped to the website / feed ad sets Blot builds. Meta's messaging-only and
 * page-only goals (CONVERSATIONS, PAGE_LIKES, EVENT_RESPONSES) are deliberately
 * absent: they require a destination_type Blot does not set, so offering them
 * would push a combination Meta rejects.
 *
 * PROBED, NOT READ OFF THE DOCS. All twelve upper-funnel pairs were validated
 * against the live Marketing API with execution_options: ['validate_only'] —
 * 12/12 accepted. Re-run after any change here: scripts/probeUpperFunnelGoals.mjs.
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
 * buildUpperFunnelPlan reads this rather than keeping its own event→goal map,
 * so every event the editor can offer resolves to something Blot can push.
 */
export function metaGoalForEvent(objective, event) {
  const map = UPPER_FUNNEL_GOALS[objectiveKey(objective)];
  if (!map) return null;
  return map[event] || map.default;
}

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
 * Which conversion event survives a structure rebuild.
 *
 * ⚠️ Always the plan's own value, for every objective, including a deliberate
 * null. buildCampaignStructure returns an event for every objective (e.g.
 * LEADS → "LEAD"), but preferring that over a null the objective change just
 * cleared would silently refill a pick the owner never made — including for
 * upper-funnel objectives, which have a real choice too (link clicks vs
 * landing page views buy different traffic). Push falls back to the
 * objective's default only when a plan reaches it having never been asked.
 */
export function mergedAdSetEvent(objective, rebuiltEvent, planEvent) {
  return planEvent ?? null;
}

/** The event to assume when a plan names none. Never guesses above the funnel. */
export function defaultOptimizationEvent(objective) {
  return OBJECTIVE_DEFAULT_EVENT[objectiveKey(objective)] || "LINK_CLICK";
}

/**
 * The conversion a Sales or website-Leads ad set targets: its own event, else the
 * plan's, clamped to what the objective can push, and the owner's own pixel event
 * when they picked one. Push and the ad set's name both read this, so the name can
 * never say a different event than the one Meta optimizes for.
 */
function adSetConversionTarget(obj, planData, adSet) {
  const legal = obj === "SALES" ? validSalesEvent : validLeadsEvent;
  return conversionTarget(
    adSet?.optimization_custom_event ? adSet : planData,
    legal(adSet?.optimization_event, planData?.optimization_event),
    OBJECTIVE_EVENTS[obj],
  );
}

/**
 * What an ad set optimizes for, read without a pixel or a Page so it works on a draft.
 * Returns { event, customEvent }, or null while the plan has no objective yet.
 * `customEvent` is the owner's own pixel event name when they picked one.
 */
export function resolveAdSetEvent(planData, adSet) {
  const obj = objectiveKey(planData?.objective);
  if (!obj) return null;
  if (obj === "LEADS" && getAdSetDestination(planData, adSet) === "INSTANT_FORM") {
    return { event: "LEAD", customEvent: null };
  }
  if (obj === "SALES" || obj === "LEADS") {
    const target = adSetConversionTarget(obj, planData, adSet);
    return { event: target.custom_event_type, customEvent: target.custom_event_str || null };
  }
  const goals = UPPER_FUNNEL_GOALS[obj];
  const event = adSet?.optimization_event || planData?.optimization_event;
  if (!goals) return { event: "LINK_CLICK", customEvent: null };
  // Same fallback push takes: an event this objective has no goal for runs on its default.
  const pushed = event && event !== "default" && goals[event] ? event : defaultOptimizationEvent(obj);
  return { event: pushed, customEvent: null };
}

/** Map Blot objective to Meta optimization_goal + promoted_object + destination_type. */
export function resolveOptimization(planData, pixelId, pageId = null) {
  /**
   * ⚠️ Normalize before comparing. plan_data.objective may be Blot form
   * ("SALES") or Meta form ("OUTCOME_SALES") depending on how it was written;
   * a bare === against one spelling falls through to the upper-funnel default,
   * pushing a Sales campaign as link clicks with no promoted object. Readers
   * here are deliberately tolerant of both spellings; the writer stays
   * canonical.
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
 * @returns {{ optimizationGoal, billingEvent, promotedObject, destinationType, leadFormId }}
 */
export function resolveAdSetOptimization(planData, adSet, { pixelId = null, pageId = null } = {}) {
  const obj = normalizeToBlotObjective(planData.objective);
  const label = adSet?.name || adSet?.role || "this ad set";

  /**
   * ⚠️ THE PIXEL IS AN AD SET FIELD ON META, SO IT IS ONE HERE. Meta carries it
   * in the ad set's `promoted_object`, not on the campaign and not on the ad —
   * two ad sets in one campaign can legitimately report to different pixels.
   * The plan-level id passed in stays the default, so an ad set that overrides
   * nothing resolves exactly as it did before.
   */
  const effectivePixelId = adSet?.pixel_id || pixelId;

  if (obj === "SALES") {
    if (!effectivePixelId) {
      throw new PlanSetupError("pixel_missing_sales", "SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    }
    // SALES conversion event can vary per ad set (buildSalesPlan cascades
    // PURCHASE→ATC on a thin ad set). Honor the ad set's own event, else plan —
    // but only if it's a valid sales event, so a stale LEAD (or any non-sales
    // value) falls back instead of getting rejected by Meta at push.
    /**
     * ⚠️ VALUE IS STILL BUYING PURCHASES, IT JUST BUYS THE BIGGER ONES. Meta's VALUE goal
     * maximises the total worth of the conversions rather than their count, which only
     * differs on a store whose order sizes vary — and only works if the pixel sends a value
     * with each Purchase. Anything but an explicit VALUE stays on OFFSITE_CONVERSIONS, so
     * every plan built before the field existed resolves exactly as it did.
     *
     * SALES only: a lead has no per-result value for Meta to maximise, which is why the
     * LEADS branch below has no equivalent and the picker is hidden there.
     */
    return {
      optimizationGoal: adSet?.performance_goal === "VALUE" ? "VALUE" : "OFFSITE_CONVERSIONS",
      billingEvent: "IMPRESSIONS",
      // An ad set may name its OWN custom event; else the plan's. Same precedence
      // as the standard enum above, so the pick survives to the last layer.
      promotedObject: { pixel_id: effectivePixelId, ...adSetConversionTarget("SALES", planData, adSet) },
      destinationType: undefined, leadFormId: null,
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
        leadFormId,
      };
    }
    if (!effectivePixelId) {
      throw new PlanSetupError("pixel_missing_leads", `Ad set "${label}" runs website leads but no Meta pixel is connected. Connect a pixel, or switch this ad set to an Instant Form.`);
    }
    return {
      optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS",
      // Ad set first, then plan — same precedence as the SALES branch above, so
      // a mixed plan can run one ad set on signups and another on form fills.
      promotedObject: { pixel_id: effectivePixelId, ...adSetConversionTarget("LEADS", planData, adSet) },
      destinationType: "WEBSITE",
      leadFormId: null,
    };
  }

  // Upper-funnel: honor the ad set's event, else the plan's (decide-once-passthrough).
  const event = adSet?.optimization_event || planData.optimization_event || "PURCHASE";
  const upperFunnel = UPPER_FUNNEL_GOALS[obj];
  if (upperFunnel) {
    return {
      optimizationGoal: upperFunnel[event] || upperFunnel.default, billingEvent: "IMPRESSIONS",
      promotedObject: null, destinationType: undefined, leadFormId: null,
    };
  }
  return {
    optimizationGoal: "LINK_CLICKS", billingEvent: "IMPRESSIONS",
    promotedObject: null, destinationType: undefined, leadFormId: null,
  };
}
