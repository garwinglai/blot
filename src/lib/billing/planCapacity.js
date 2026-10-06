/**
 * What a month of credits actually buys, in the units a buyer thinks in.
 *
 * DERIVED from PLANS[planId], never written down. The pricing card used to
 * hardcode its counts with a comment asking the next person to update them by
 * hand, which is exactly how a card ends up promising a number the plan no
 * longer buys.
 *
 * ⚠️ REBUILT 2026-10-05 WITH THE REPRICING. The card used to quote three shares
 * of one pool (campaigns, analyses, images), and the analyses line undercounted
 * by ~8x because the agent's daily reads were hidden inside the campaign line.
 * Now the plan states its campaigns outright (`liveCampaigns`), every campaign's
 * month is reserved first, and the card's one estimate is how many ads the rest
 * of the credits make. Analysis and monitoring are not counted on the card
 * because they come with every campaign, so the card says so in words.
 *
 * UNIT COSTS, measured from credit_ledger (30 days to 2026-10-03), rounded UP so
 * the counts understate:
 *
 *   campaignMonth — 1,200. One live campaign for a month: a build conversation
 *                   (median $1.30, p90 $2.61, so ~330 with its launch ads), the
 *                   agent watching it on the LIGHTER schedule (~690: a quick
 *                   check daily, a full Opus read at ~64 about twice a week), and
 *                   ~15 managing chat turns at ~12.
 *
 *                   ⚠️ ON TODAY'S SCHEDULE (a full read every morning) the agent
 *                   alone is ~1,920 and this number is wrong by ~2x. The counts
 *                   below are a promise the agent schedule work has to keep.
 *
 *   ad            — 30. One finished ad: the picture (Nano Banana Pro, 15) plus
 *                   writing it and its prompt (~9), measured at ~24, plus room
 *                   for a redo.
 *
 * WHAT THE CARD QUOTES:
 *
 *              Light (2,200)        Pro (6,000)
 *   campaigns      1                    3
 *   reserved   1,200                3,600
 *   ads           30 (1,000 / 30)      80 (2,400 / 30)
 */

import { PLANS } from "./creditConfig";

export const UNIT_COST = { campaignMonth: 1200, ad: 30 };

/**
 * What one finished ad measured at, before the redo allowance in UNIT_COST.ad.
 * ⚠️ THIS GAP IS THE CARD'S SLACK. Pro's quoted month (3 campaigns + 80 ads) is
 * exactly 6,000 at the budgeted 30, and 5,520 (92%) at the measured 24. The test
 * pins the slack against this number, so shrinking UNIT_COST.ad toward it has to
 * come with fewer promised ads.
 */
export const MEASURED_AD_COST = 24;

/** Round down to a readable step, so the card reads "30" and not "33". Floor,
 *  never round: the count has to stay under what the credits actually buy. */
const readable = (n) => (n >= 20 ? Math.floor(n / 10) * 10 : Math.floor(n));

/**
 * @param {string} planId
 * @returns {{ campaigns: number, adImages: number } | null}
 *   null for a plan with no monthly credits or no campaign allowance (free).
 */
export function planCapacity(planId) {
  const plan = PLANS[planId];
  if (!plan?.monthlyGrant || !plan.liveCampaigns) return null;
  const left = plan.monthlyGrant - plan.liveCampaigns * UNIT_COST.campaignMonth;
  return {
    campaigns: plan.liveCampaigns,
    adImages: readable(Math.max(0, left) / UNIT_COST.ad),
  };
}

/** Credits the quoted month costs, all of it together: the check that the
 *  card's claims fit inside the grant at once, not one at a time. */
export function capacityCreditCost(planId, cap = planCapacity(planId)) {
  if (!cap) return 0;
  return cap.campaigns * UNIT_COST.campaignMonth + cap.adImages * UNIT_COST.ad;
}

/**
 * The featured card's value badge, measured in ADS, the one estimate the card
 * prints. Derived, so if a grant moves the ratio the wording follows instead of
 * sitting there overstating. Pro makes 80 against Light's 30, so 2.67x.
 */
export function capacityMultipleLabel(planId, basePlanId) {
  const base = planCapacity(basePlanId)?.adImages;
  const mine = planCapacity(planId)?.adImages;
  if (!base || !mine) return null;
  const m = mine / base;
  if (m < 2) return null;
  if (m >= 4) return `${Math.floor(m)}x the ads`;
  if (m >= 3) return m === 3 ? "Triple the ads" : "More than triple the ads";
  return m === 2 ? "Double the ads" : "More than double the ads";
}
