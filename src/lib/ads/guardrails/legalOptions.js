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
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";

// Meta-legal conversion/optimization events per objective, intersected with what
// the per-objective builders consume today.
/**
 * ⚠️ THIS WAS A HAND-KEPT COPY AND IT IS WHY THE STRATEGIST'S MENU WENT STALE.
 *
 * legalOptionsFor() is literally the list of options handed to the LLM, so
 * whatever is missing here Blot cannot choose — no error, it simply never
 * appears. When resolveOptimization's lists grew to Meta's real upper-funnel
 * goals, this file still said Traffic meant link clicks or landing page views,
 * so the editor offered a human four options while the planner knew two. Derive
 * from the same source push validates against and the two cannot part again.
 *
 * The commentary that used to live here on WHY each event is legal (signup-led
 * conversions, the pixel clamp) now sits with the lists in resolveOptimization.
 */
const OBJECTIVES = ["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"];
const EVENTS_BY_OBJECTIVE = Object.freeze(
  Object.fromEntries(OBJECTIVES.map((o) => [o, Object.freeze(optimizationEventOptions(o))])),
);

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
