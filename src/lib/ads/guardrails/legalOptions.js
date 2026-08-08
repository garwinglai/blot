/**
 * Legal objective → optimization-event pairs (BLOT-GENERIC-STRATEGIST-PLAN.md A6).
 *
 * Single source of truth for "what objective + event combos are legal AND
 * buildable" — the strategist's choice menu and a post-choice validator both read
 * here, so plan-time validation and the strategist never disagree (no parallel
 * Meta-rules table that drifts).
 *
 * Source: Meta Marketing API objective ↔ optimization_goal/promoted-event
 * compatibility | confidence: HIGH (platform rule, not opinion).
 *
 * SCOPE: only objectives Blot can currently BUILD are listed. routeObjective has
 * builders for all five (SALES/LEADS per-objective, TRAFFIC/ENGAGEMENT/AWARENESS
 * via the shared buildUpperFunnelPlan); APP exists but stays blocked by
 * supportedObjectives. When a new builder lands, add its objective + legal
 * events here — that's the one edit needed to let the strategist choose it.
 */
import { supportedObjectives } from "./supportedObjectives";

// Meta-legal conversion/optimization events per objective, intersected with what
// the per-objective builders consume today.
const EVENTS_BY_OBJECTIVE = Object.freeze({
  OUTCOME_SALES: ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"],
  // LEAD covers form fills and demo requests. COMPLETE_REGISTRATION is the
  // standard event for an account signup or free-trial start — the terminal
  // conversion for a signup-led business, which previously had no legal way to
  // be expressed and got mislabelled as a form fill. SUBSCRIBE covers a paid
  // subscription start where the charge happens on the landing path but the
  // volume is too thin to run Sales. All three are OFFSITE_CONVERSIONS on the
  // same promoted_object shape, so buildLeadsPlan handles them identically.
  OUTCOME_LEADS: ["LEAD", "COMPLETE_REGISTRATION", "SUBSCRIBE"],
  // Upper-funnel objectives (buildUpperFunnelPlan). Traffic clamps LPV→LINK_CLICK
  // when no pixel; engagement/awareness need no pixel.
  OUTCOME_TRAFFIC: ["LINK_CLICK", "LANDING_PAGE_VIEWS"],
  OUTCOME_ENGAGEMENT: ["POST_ENGAGEMENT", "THRUPLAY"],
  OUTCOME_AWARENESS: ["REACH", "THRUPLAY"],
});

/**
 * The strategist's choice menu for a business. Returns the buildable objectives
 * and their legal events so the prompt can present real options and the schema
 * choice is guaranteed routable.
 *
 * @returns {{ objectives: string[], events_by_objective: Record<string,string[]> }}
 */
export function legalOptionsFor() {
  const objectives = Object.keys(EVENTS_BY_OBJECTIVE).filter(
    (objective) => supportedObjectives({ objective }).pass,
  );
  const events_by_objective = {};
  for (const objective of objectives) {
    events_by_objective[objective] = [...EVENTS_BY_OBJECTIVE[objective]];
  }
  return { objectives, events_by_objective };
}

/**
 * Post-choice validator (defense in depth alongside the schema enums): is this
 * objective+event pair legal AND buildable?
 * @returns {{ legal: boolean, reason?: string }}
 */
export function isLegalChoice(objective, event) {
  if (!supportedObjectives({ objective }).pass) {
    return { legal: false, reason: `Objective ${objective} is not supported yet.` };
  }
  const legalEvents = EVENTS_BY_OBJECTIVE[objective];
  if (!legalEvents) {
    return { legal: false, reason: `No builder for objective ${objective} yet.` };
  }
  if (!legalEvents.includes(event)) {
    return {
      legal: false,
      reason: `Event ${event} is not valid for ${objective}. Legal: ${legalEvents.join(", ")}.`,
    };
  }
  return { legal: true };
}
