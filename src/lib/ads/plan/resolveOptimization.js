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

/**
 * Upper-funnel plan event → Meta optimization_goal. Mirrors goal_by_event in
 * buildUpperFunnelPlan (the builder already validity-clamped the event, e.g.
 * landing-page views without a pixel never reach here). `default` covers plans
 * built before the event was persisted.
 */
const UPPER_FUNNEL_GOALS = {
  TRAFFIC: { LINK_CLICK: "LINK_CLICKS", LANDING_PAGE_VIEWS: "LANDING_PAGE_VIEWS", default: "LINK_CLICKS" },
  ENGAGEMENT: { POST_ENGAGEMENT: "POST_ENGAGEMENT", THRUPLAY: "THRUPLAY", default: "POST_ENGAGEMENT" },
  AWARENESS: { REACH: "REACH", THRUPLAY: "THRUPLAY", default: "REACH" },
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

/** Map Blot objective to Meta optimization_goal + promoted_object + destination_type. */
export function resolveOptimization(planData, pixelId, pageId = null) {
  const obj = planData.objective;
  const event = planData.optimization_event || "PURCHASE";
  if (obj === "SALES") {
    if (!pixelId) {
      throw new PlanSetupError("pixel_missing_sales", "SALES campaigns require a Meta pixel. Connect a pixel in Settings before pushing.");
    }
    return { optimizationGoal: "OFFSITE_CONVERSIONS", billingEvent: "IMPRESSIONS", promotedObject: { pixel_id: pixelId, custom_event_type: validSalesEvent(planData.optimization_event) } };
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
        custom_event_type: validLeadsEvent(planData.optimization_event),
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
  const obj = planData.objective;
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
      promotedObject: { pixel_id: pixelId, custom_event_type: event },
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
        custom_event_type: validLeadsEvent(adSet?.optimization_event, planData.optimization_event),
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
