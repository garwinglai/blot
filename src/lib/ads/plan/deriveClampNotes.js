/**
 * deriveClampNotes — surface what the push can't do, on the plan brief.
 *
 * Some gaps only bite at PUSH (after the user has already approved the plan) and are
 * invisible on the brief they approved. The clearest one is a campaign that sends people
 * to a page with no page to send them to: nothing stands in for the link, so the launch
 * is blocked until the owner adds one.
 *
 * This derives user-facing decision_notes from the FINAL assembled plan_data (the ground
 * truth) plus the original intent, so it covers EVERY plan path uniformly — no per-builder
 * threading. Pure + additive: returns notes to append to plan_data.decision_notes (same
 * {key,severity,title,detail} shape as buildDecisionNotes). New clamps (geo radius,
 * retention drop) plug in here as their raw inputs become available on the plan.
 */

import { getPlanLandingUrl } from "./planAccessors";

/**
 * @param {Object} params
 * @param {Object} params.planData               final assembled plan_data
 * @param {boolean} params.usesWebsiteDestination true when Meta sends the ads to a page
 *   (SALES / TRAFFIC / website LEADS, see pageLinkRule); false for Instant Forms and for
 *   awareness and engagement, which run without one.
 * @returns {Array<{key:string,severity:string,title:string,detail:string}>}
 */
export function deriveClampNotes({ planData, usesWebsiteDestination }) {
  const notes = [];

  // No product page on a campaign that needs one. Blot couldn't check the destination
  // either, because there was nothing to open, so this is the only place that says why.
  if (usesWebsiteDestination && !getPlanLandingUrl(planData)) {
    notes.push({
      key: "landing_page_missing",
      severity: "critical",
      title: "These ads have no page to send people to",
      detail: "No product page link is set, and Meta won't launch this campaign without one. Blot also couldn't check the destination, because there was no page to open. Add the link to the product, or to each ad's Destination, before you launch.",
    });
  }

  return notes;
}
