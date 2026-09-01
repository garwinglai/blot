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
 *   campaign — 2,200. A whole build conversation (intake, strategy, creative
 *              briefs, titler).
 *
 *              ⚠️ RAISED FROM 1,200 TO MATCH OBSERVED CAPACITY, NOT A NEW
 *              MEASUREMENT. 1,200 was this file's own admitted projection — the
 *              post-cache-fix median "plus headroom", flagged in the note below
 *              as the first thing to re-measure. It quoted 5 campaigns a month
 *              on Light and 16 on Pro; the real figures are nearer 3 and 9,
 *              which is what 2,200 produces. That lands inside the 1,138-7,385
 *              range real builds measured and just above the ~1,900 raw median,
 *              which is the shape you would expect once the cheap turns of a
 *              build are counted alongside the expensive ones.
 *
 *              ⚠️ IT IS STILL THE LEAST-EVIDENCED NUMBER HERE. Confirm it the
 *              way the note below says: group credit_ledger by conversation,
 *              join campaign_plans, take the median.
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
 * WHAT THE CARD NOW QUOTES, and what it costs against the grant:
 *
 *              Light (13,000)        Pro (36,000)
 *   campaigns     3                     9
 *   analyses      4                    12
 *   page reviews  4                    11
 *   ad images    13                    30
 *   ----------------------------------------------
 *   spends     9,750 of 13,000     27,800 of 36,000
 *                 (75%)                (77%)
 *
 * The four are spent from ONE pool, so they are shares of a realistic month —
 * not four independent maximums. A user who does nothing but generate images
 * gets far more than `adImages` says. That is the safe direction to be wrong.
 */

import { PLANS } from "./creditConfig";

// ⚠️ DIVIDED BY 10 ON 2026-08-31 WITH THE PEG, NOT RE-DERIVED. CREDITS_PER_USD went
// 1000 -> 100, so every figure here means the same dollars it always did:
// campaign $2.20, analysis $0.20, landingPage $0.10, adImage $0.15. The four
// counts the pricing card quotes are unchanged, which is the check that this
// migration was arithmetic and not a repricing.
const UNIT_COST = { campaign: 220, analysis: 20, landingPage: 10, adImage: 15 };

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
 * ⚠️ SUMS TO 0.80, DOWN FROM 0.98, AND THAT IS THE LEVER THAT LOWERED THE OTHER
 * THREE COUNTS. Raising the campaign unit cost only moves the campaign line;
 * analyses, page reviews and images are computed from their own shares, so they
 * would have stayed at 7/7/20 and 20/20/60 beside a campaign count that had
 * nearly halved — a card claiming 3 campaigns and 60 images describes nobody's
 * month.
 *
 * The honest way down was the shares, not the unit costs. adImage is pinned to a
 * real list price (Nano Banana Pro at $0.15) and analysis and landingPage are
 * already budgeted 6x and 2x above measurement, so inflating any of them would
 * have been inventing a cost to hit a number. Lowering the shares instead says
 * something true and checkable: a realistic month spends less of the pool on
 * these than the old split assumed, and the 20% that is now unallocated is
 * headroom the quoted month never touches.
 *
 * The previous 0.98 was itself a correction — it used to sum to exactly 1 and
 * rely on the floor rounding below for any headroom at all, which is luck, not
 * design.
 */
const SHARE = { campaign: 0.55, analysis: 0.067, landingPage: 0.033, adImage: 0.15 };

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
export function capacityCreditCost(planId, cap = planCapacity(planId)) {
  if (!cap) return 0;
  return (
    cap.campaigns * UNIT_COST.campaign
    + cap.analyses * UNIT_COST.analysis
    + cap.landingPages * UNIT_COST.landingPage
    + cap.adImages * UNIT_COST.adImage
  );
}

/** How much of the grant the quoted mix allocates. The rest is headroom the
 *  balanced month never touches — and the top of every range below. */
const ALLOCATED = Object.values(SHARE).reduce((a, b) => a + b, 0);

/**
 * The same four claims as a RANGE rather than a single number.
 *
 * ⚠️ THE TWO ENDS ARE ONE MIX AT TWO FULLNESSES, NOT A GUESS EITHER SIDE OF A
 * GUESS. The low end is what SHARE buys — a balanced month that leaves 20% of
 * the grant unspent. The high end is the identical mix scaled to use the whole
 * grant. So the range answers a real question ("what if I actually use my
 * month?") instead of decorating one number with error bars.
 *
 * ⚠️ THE TOP OF ALL FOUR RANGES IS SIMULTANEOUSLY AFFORDABLE, and the test pins
 * that. This is the property that makes a range safe to print where a single
 * number was: a reader adds the four upper bounds together in their head, and on
 * both plans that sum still fits inside the month. If a future share or unit
 * cost breaks it, the card starts promising a month that cannot exist.
 *
 * ⚠️ NOT DERIVED BY PADDING THE LOW NUMBER. An earlier sketch took the floored
 * count and added one. That reads the same and means nothing — the gap has to
 * come from the credits, or the second number is decoration.
 */
export function planCapacityRange(planId) {
  const grant = PLANS[planId]?.monthlyGrant;
  const low = planCapacity(planId);
  if (!grant || !low) return null;

  const full = (unit) => readable((grant * (SHARE[unit] / ALLOCATED)) / UNIT_COST[unit]);
  return {
    campaigns: [low.campaigns, full("campaign")],
    analyses: [low.analyses, full("analysis")],
    landingPages: [low.landingPages, full("landingPage")],
    adImages: [low.adImages, full("adImage")],
  };
}

/** The upper end of every range, as a capacity object — what the whole grant
 *  buys at the quoted mix. */
export function planCapacityCeiling(planId) {
  const r = planCapacityRange(planId);
  if (!r) return null;
  return {
    campaigns: r.campaigns[1],
    analyses: r.analyses[1],
    landingPages: r.landingPages[1],
    adImages: r.adImages[1],
  };
}

/**
 * The featured card's value badge, measured in CAMPAIGNS rather than credits.
 *
 * ⚠️ IT USED creditsMultipleLabel AND THAT STOPPED MAKING SENSE. Pro holds 2.77x
 * Light's credits, so the badge read "More than double the value" — a ratio of a
 * unit the card no longer prints anywhere, now that the credit line has been
 * removed. A badge should measure the thing the bullets beside it measure.
 *
 * On campaigns the ratio is exactly 3 (3 against 9), so the honest label is also
 * the stronger one. It stays derived: if a grant or unit cost moves the ratio off
 * 3, the wording follows rather than sitting there overstating.
 */
export function capacityMultipleLabel(planId, basePlanId) {
  const base = planCapacity(basePlanId)?.campaigns;
  const mine = planCapacity(planId)?.campaigns;
  if (!base || !mine) return null;
  const m = mine / base;
  if (m < 2) return null;
  if (m >= 4) return `${Math.floor(m)}x the campaigns`;
  if (m >= 3) return m === 3 ? "Triple the value" : "More than triple the value";
  return m === 2 ? "Double the value" : "More than double the value";
}
