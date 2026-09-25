/**
 * What a month of credits actually buys, in the units a buyer thinks in:
 * campaigns, analyses, ad images.
 *
 * DERIVED from PLANS[planId].monthlyGrant, never written down. The pricing card
 * used to hardcode these counts with a comment telling the next person to update
 * them by hand when credits changed — which is exactly how a card ends up
 * promising a number the plan no longer buys.
 *
 * ⚠️ A CAMPAIGN IS NOW A MONTHLY COST, NOT A ONE-OFF BUILD. That is the change that
 * broke every number in this file on 2026-09-24. Blot auto-creates a daily agent for
 * every campaign (opt-OUT), so a live campaign keeps spending after the build
 * conversation ends, whether or not the owner opens the app. `campaign` therefore
 * costs a CAMPAIGN-MONTH now — build, agent, and the chat around it — and the bullet
 * "{n} campaigns a month" finally means what it says.
 *
 * UNIT COSTS are measured from real usage in credit_ledger, then rounded UP, so the
 * counts below understate what a month really covers:
 *
 *   campaign — 1,300. One campaign, run for one month. Measured at 1,283:
 *                280 build (a median build conversation at post-cache-fix prices,
 *                plus its images) + 509 agent + ~20 managing turns at 19 + a
 *                six-image creative refresh.
 *
 *                ⚠️ THE AGENT IS 40% OF IT AND THAT FRACTION IS THE THING TO WATCH.
 *                509 assumes a TRIAGED agent: a cheap notice pass daily, a full Opus
 *                read about twice a week. On the cadence that is live TODAY — a full
 *                read every morning — the agent alone is 1,459 and a campaign-month is
 *                2,233, so a 3,500 grant buys ONE campaign, not two. These counts are
 *                a promise the cadence work has to land before they are true.
 *
 *   analysis — 50. Measured p50 of ten real Opus runs: 62 before the cache fix, 48
 *                after. ⚠️ THIS WAS 20, AND 20 WAS WRONG BY 2.4x — carried over from a
 *                single early sample and never re-measured.
 *
 *   adImage  — 15. Nano Banana Pro at $0.15, its list price in GEN_COSTS_USD. The
 *                dearest image model we route to, so no cheaper route falls short.
 *
 * ⚠️ `landingPage` IS GONE (2026-09-25). The card stopped quoting page reviews, and the
 * unit went with the bullet rather than lingering as a number nothing prints — the test
 * in billingIntervals pins one derived count per volume line, so the two cannot drift.
 * Page reviews still happen and still cost; they simply are not a claim any more.
 *
 * WHAT THE CARD QUOTES, and what it costs against the grant:
 *
 *              Light (3,500)        Pro (8,500)
 *   campaigns     2                     5
 *   analyses      2                     6
 *   ad images    20                    50
 *   ----------------------------------------------
 *   spends     3,000 of 3,500     7,550 of 8,500
 *                 (86%)               (89%)
 *
 * The three are spent from ONE pool, so they are shares of a realistic month — not
 * three independent maximums. A user who does nothing but generate images gets far
 * more than `adImages` says. That is the safe direction to be wrong.
 *
 * ⚠️ THE `analyses` LINE NOW UNDERSTATES BADLY, AND IT IS A COPY PROBLEM, NOT A
 * NUMBER ONE. It counts analyses the owner runs BY HAND, on top of their campaigns.
 * But the agent already reads every live campaign for them, ~8.7 times a month, paid
 * for inside `campaign` — so Light really performs about 17 analyses while the card
 * says 2. Fixing that means changing what the bullet SAYS (PRICING_V2.volume), not
 * what this file computes, which is why it is flagged here rather than fudged.
 */

import { PLANS } from "./creditConfig";

// Credits, at the peg of 1 credit = $0.01 COGS. So: campaign $13.00, analysis $0.50,
// adImage $0.15. See the header for how each was measured.
const UNIT_COST = { campaign: 1300, analysis: 50, adImage: 15 };

/**
 * Share of a month's credits each activity gets.
 *
 * ⚠️ THE CAMPAIGN SHARE IS NOW THE WHOLE STORY, AND THAT IS NOT A PREFERENCE — IT IS
 * WHAT AN ALWAYS-ON AGENT DOES TO THE ARITHMETIC. The previous split gave campaigns
 * 55% of a month because a campaign was a build conversation and then silence. A live
 * campaign now carries a daily agent, so it keeps spending all month, and the campaign
 * line has to be able to buy that. At 0.55 a 3,500-credit grant would claim EIGHT
 * campaigns against a unit cost that no longer described one.
 *
 * ⚠️ 0.79 IS SOLVED FOR, NOT PICKED. It is the band where both plans land on the
 * counts the pricing decision was made against — Light 2 campaigns, Pro 5:
 *
 *     2 on 3,500 needs  S >= 0.743      3 on 3,500 starts at S >= 1.114
 *     5 on 8,500 needs  S >= 0.765      6 on 8,500 starts at S >= 0.918
 *
 * so any S in [0.765, 0.918) gives 2 and 5, and 0.79 sits just inside the floor rather
 * than near the ceiling. Move a grant and this has to be re-solved, not nudged.
 *
 * ⚠️ PRO CANNOT CARRY SIX CAMPAIGNS AT $149, AND NO SHARE FIXES THAT. Six campaign-months
 * is 7,800 credits of an 8,500 grant, leaving 700 for everything else, so the card would
 * be quoting a month that does not fit. Five is what the grant honestly buys, which is
 * why the featured badge now reads "More than double the value" rather than "Triple".
 *
 * ⚠️ SUMS TO 0.93, UP FROM 0.80. The old 20% of unallocated headroom was affordable
 * when the campaign line was a build; it is not now that the same line has to carry
 * the agent too. The headroom that matters is still there and it comes from the FLOOR
 * in `readable` rather than from the shares: the quoted month spends 88% of Light and
 * 93% of Pro, and the test below pins that the four upper bounds are simultaneously
 * affordable — which is the property that makes a range safe to print.
 */
const SHARE = { campaign: 0.79, analysis: 0.04, adImage: 0.1 };

/** Round down to a readable step, so the card reads "60" and not "67". Floor,
 *  never round: the count has to stay under what the credits actually buy.
 *  Small counts keep every unit — dropping 6 to 0 would be worse than exact. */
const readable = (n) => (n >= 20 ? Math.floor(n / 10) * 10 : Math.floor(n));

/**
 * @param {string} planId
 * @returns {{ campaigns: number, analyses: number, adImages: number } | null}
 *   null for a plan that grants no monthly credits (free).
 */
export function planCapacity(planId) {
  const grant = PLANS[planId]?.monthlyGrant;
  if (!grant) return null;

  return {
    campaigns: readable((grant * SHARE.campaign) / UNIT_COST.campaign),
    analyses: readable((grant * SHARE.analysis) / UNIT_COST.analysis),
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
