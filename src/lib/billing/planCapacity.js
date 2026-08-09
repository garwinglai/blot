/**
 * What a month of credits actually buys, in the units a buyer thinks in:
 * campaigns, analyses, ad images.
 *
 * DERIVED from PLANS[planId].monthlyGrant, never written down. The pricing card
 * used to hardcode these counts with a comment telling the next person to update
 * them by hand when credits changed — which is exactly how a card ends up
 * promising a number the plan no longer buys.
 *
 * UNIT COSTS are measured from real usage in credit_ledger, then rounded UP, so
 * the counts below understate what a month really covers:
 *
 *   campaign — 450. A whole build conversation (intake, strategy, creative
 *              briefs, titler). Measured p50 was 154 and p75 was 453; we budget
 *              at the p75, so a heavy build still fits.
 *   analysis — 200. Measured runs landed at 33, but on a single run. Budgeted 6x
 *              above it rather than quoting a number we have one sample of.
 *   adImage  — 150. Nano Banana Pro at $0.15, its list price in GEN_COSTS_USD.
 *              The dearest image model we route to, so no cheaper route can make
 *              this count fall short.
 *   landingPage — 100. The one unit DERIVED rather than measured, because a page
 *              read is not billed under its own action: the Firecrawl fetch is
 *              (2 pages, 2 credits) but the expensive half lands inside whatever
 *              `chat` or `analysis` turn looked at it. From the parts: 8 phone
 *              tiles + 6 desktop tiles ≈ 14,400 image tokens, plus ~2,000 for the
 *              page text, ≈ 49 credits of Sonnet input, plus the reply that reads
 *              them, plus the 2 scrape credits. Budgeted at ~2x that, the same
 *              posture as `analysis`. Re-measure once scrape rows have built up.
 *
 * The four are spent from ONE pool, so they are shares of a realistic month —
 * not four independent maximums. A user who does nothing but generate images
 * gets far more than `adImages` says. That is the safe direction to be wrong.
 */

import { PLANS } from "./creditConfig";

const UNIT_COST = { campaign: 450, analysis: 200, landingPage: 100, adImage: 150 };

/**
 * Share of a month's credits each activity gets. Images dominate because they
 * are the expensive part of the work and the reason people run out.
 *
 * Sums to 0.98, NOT 1.0 — the slack is deliberate and explicit. It used to sum to
 * exactly 1 and rely on the floor rounding below to leave the month any headroom
 * at all, which is luck, not design: adding landingPage re-rolled those roundings
 * and pushed the quoted month to 97.6% of the grant on Pro. Headroom you can only
 * get by rounding is headroom you lose the next time a unit cost moves.
 */
const SHARE = { campaign: 0.12, analysis: 0.1, landingPage: 0.06, adImage: 0.7 };

/** Round down to a readable step, so the card reads "60" and not "67". Floor,
 *  never round: the count has to stay under what the credits actually buy.
 *  Small counts keep every unit — dropping 6 to 0 would be worse than exact. */
const readable = (n) => (n >= 20 ? Math.floor(n / 10) * 10 : Math.floor(n));

/**
 * @param {string} planId
 * @returns {{ campaigns: number, analyses: number, landingPages: number, adImages: number } | null}
 *   null for a plan that grants no monthly credits (free).
 */
export function planCapacity(planId) {
  const grant = PLANS[planId]?.monthlyGrant;
  if (!grant) return null;

  return {
    campaigns: readable((grant * SHARE.campaign) / UNIT_COST.campaign),
    analyses: readable((grant * SHARE.analysis) / UNIT_COST.analysis),
    landingPages: readable((grant * SHARE.landingPage) / UNIT_COST.landingPage),
    adImages: readable((grant * SHARE.adImage) / UNIT_COST.adImage),
  };
}

/** Credits the quoted month actually costs — the check that the card's four
 *  claims fit inside the grant together, not just one at a time. */
export function capacityCreditCost(planId) {
  const cap = planCapacity(planId);
  if (!cap) return 0;
  return (
    cap.campaigns * UNIT_COST.campaign
    + cap.analyses * UNIT_COST.analysis
    + cap.landingPages * UNIT_COST.landingPage
    + cap.adImages * UNIT_COST.adImage
  );
}
