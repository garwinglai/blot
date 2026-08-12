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
 *   campaign — 1,200. A whole build conversation (intake, strategy, creative
 *              briefs, titler).
 *
 *              ⚠️ THIS WAS 450, AND 450 WAS WRONG BY ROUGHLY 4x. It was measured
 *              before the tool surface and planning prompt grew to their current
 *              size, and nothing ever re-measured it. Joining credit_ledger to
 *              campaign_plans over 14 real builds puts the true range at
 *              1,138–7,385 credits, median ~1,900. So this card quoted a month
 *              that did not exist — and SIGNUP_GRANT was sized off the same
 *              fiction, which is why a tester's 3,000 free credits ran out in 12
 *              chat turns without ever reaching a campaign.
 *
 *              1,200 is that median AFTER the prompt-cache fix (which stopped
 *              re-writing the ~50k-token tools+system prefix on nearly every
 *              turn), plus headroom. It is the one unit here that is part
 *              projection rather than pure measurement, so it is the FIRST thing
 *              to re-measure once post-fix builds have landed: group
 *              credit_ledger by conversation, join campaign_plans, take the
 *              median.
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

const UNIT_COST = { campaign: 1200, analysis: 200, landingPage: 100, adImage: 150 };

/**
 * Share of a month's credits each activity gets.
 *
 * ⚠️ THESE FOLLOW WHERE THE MONEY ACTUALLY GOES, and it is not where this file
 * used to assume. The old split gave images 70% and campaigns 12% on the belief
 * that "images are the expensive part and the reason people run out". Fourteen
 * days of real ledger says the opposite, decisively:
 *
 *     chat 80%   ·   images 9.7%   ·   video 6.6%   ·   everything else 3.7%
 *
 * The conversation IS the product and the conversation is what costs. Leaving the
 * shares pointed at images meant the campaign count — the number a buyer actually
 * reads — was computed from 12% of a month, so honest unit costs would have made
 * the card claim ONE campaign on Light. The claim was only ever survivable because
 * the unit cost underneath it was four times too low. Two errors cancelling is not
 * a number you can ship.
 *
 * Sums to 0.98, NOT 1.0 — the slack is deliberate and explicit. It used to sum to
 * exactly 1 and rely on the floor rounding below to leave the month any headroom
 * at all, which is luck, not design: adding landingPage re-rolled those roundings
 * and pushed the quoted month to 97.6% of the grant on Pro. Headroom you can only
 * get by rounding is headroom you lose the next time a unit cost moves.
 */
const SHARE = { campaign: 0.55, analysis: 0.12, landingPage: 0.06, adImage: 0.25 };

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
