/**
 * deriveClampNotes — surface silent clamps / fallbacks on the plan brief.
 *
 * Some deterministic adjustments only happen at PUSH (after the user has
 * already approved the plan) and are invisible on the brief they approved — the
 * clearest example is the landing-page → homepage fallback, which silently
 * points every ad at the business homepage when no product page URL is set.
 * That tanks conversion and the owner never sees it.
 *
 * This derives user-facing decision_notes from the FINAL assembled plan_data
 * (the ground truth) plus the original intent, so it covers EVERY plan path
 * uniformly — no per-builder threading. Pure + additive: returns notes to
 * append to plan_data.decision_notes (same {key,severity,title,detail} shape as
 * buildDecisionNotes). New clamps (geo radius, retention drop) plug in here as
 * their raw inputs become available on the plan.
 */

import { getPlanLandingUrl } from "./planAccessors";

/**
 * @param {Object} params
 * @param {Object} params.planData               final assembled plan_data
 * @param {string|null} params.businessUrl        business homepage (the push fallback target)
 * @param {boolean} params.usesWebsiteDestination true when ads send clicks to a
 *   website (SALES / TRAFFIC); false for native lead forms, which never use a
 *   landing page — so the fallback can't bite them.
 * @returns {Array<{key:string,severity:string,title:string,detail:string}>}
 */
export function deriveClampNotes({ planData, businessUrl, usesWebsiteDestination }) {
  const notes = [];

  // Landing page → homepage fallback. No product/landing URL is set, so push
  // points every ad at the business homepage. Surface it BEFORE approval: a
  // homepage makes people hunt for the offer, which usually cuts conversions
  // hard, and the owner can fix it by adding the product's page URL.
  if (usesWebsiteDestination && businessUrl && !getPlanLandingUrl(planData)) {
    notes.push({
      key: "landing_page_homepage_fallback",
      severity: "warn",
      title: "Your ads will send clicks to your homepage, not a product page",
      detail: `No product page URL is set for this campaign, so every ad will point to ${businessUrl}. A homepage makes people hunt for the offer, which usually cuts conversions hard. Add the product's page URL in its details so clicks land straight on what the ad is selling.`,
    });
  }

  // No product page AND no homepage — these ads have nowhere to go at all. Rarer than the fallback
  // above and strictly worse: push sends every click to an empty string.
  //
  // ⚠️ THIS IS THE CASE THAT USED TO PASS IN TOTAL SILENCE, AND IT IS WHY IT IS SPELLED OUT AS ITS
  // OWN NOTE. The warning above is gated on `businessUrl` being present, so a plan with NO url
  // anywhere fell through both branches and said nothing — and checkPlanDestination skipped for the
  // same reason, so nobody read the page and nobody said why. Two features going quiet on the same
  // missing value looked exactly like two features being broken. Live on nomohaus.com 2026-08-29,
  // that is what it looked like.
  if (usesWebsiteDestination && !businessUrl && !getPlanLandingUrl(planData)) {
    notes.push({
      key: "landing_page_missing",
      severity: "critical",
      title: "These ads have no page to send clicks to",
      detail: "No product page URL is set for this campaign and there's no website on your business profile either, so there's nothing for the ads to link to. Blot also couldn't check the destination before launch, because there was no destination to open. Add the product's page URL in its details, or your website in your brand kit, before you push.",
    });
  }

  return notes;
}
