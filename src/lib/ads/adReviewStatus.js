/**
 * Whether Meta is still reviewing an ad, and what to tell the owner about it.
 *
 * ⚠️ REVIEW IS AN AD-LEVEL FACT AND ONLY AN AD-LEVEL FACT. Probing a live
 * campaign mid-review returns campaign ACTIVE, ad set ACTIVE, and one of three
 * ads PENDING_REVIEW while the other two deliver. So there is no such thing as
 * "the campaign is in review": the campaign is running and spending, and some
 * of its ads cannot yet run. A campaign-level "Meta is reviewing this campaign"
 * would be false in exactly the case it was written for, and would tell someone
 * whose ads are already spending that nothing is happening yet.
 *
 * Pure, so the wording can be tested against Meta's real effective_status
 * vocabulary without a network call.
 */

/**
 * Still in Meta's queue. effective_status reports these even while the ad is
 * paused, because Meta reviews ads at creation rather than at go-live — so
 * their ABSENCE is what marks an ad as cleared, whether it ended up live or
 * still switched off.
 */
export const AD_REVIEW_PENDING_STATES = new Set([
  "PENDING_REVIEW",
  "IN_PROCESS",
  "PREAPPROVED",
]);

/** Meta looked at it and said no. Not a wait, and not something time fixes. */
export const AD_REVIEW_REJECTED_STATE = "DISAPPROVED";

export function isAwaitingReview(ad) {
  return AD_REVIEW_PENDING_STATES.has(ad?.effectiveStatus || ad?.effective_status);
}

export function isRejected(ad) {
  return (ad?.effectiveStatus || ad?.effective_status) === AD_REVIEW_REJECTED_STATE;
}

/**
 * @param {Array<object>} ads — transformed or raw Meta ads.
 * @returns {{ total: number, inReview: number, rejected: number, allInReview: boolean } | null}
 *   null when there is nothing to say (no ads, or every ad has cleared).
 */
export function summarizeAdReview(ads) {
  const list = Array.isArray(ads) ? ads : [];
  if (list.length === 0) return null;

  const inReview = list.filter(isAwaitingReview).length;
  const rejected = list.filter(isRejected).length;
  if (inReview === 0 && rejected === 0) return null;

  return {
    total: list.length,
    inReview,
    rejected,
    allInReview: inReview === list.length,
  };
}

/**
 * The sentence for the header chip.
 *
 * ⚠️ IT COUNTS. "Meta is reviewing this campaign" reads as "nothing is running",
 * which is wrong whenever even one ad has cleared — and one clearing before the
 * others is the normal case, not the edge case. Naming the number is the whole
 * difference between "wait" and "two of these are already spending".
 *
 * The 24 hours is Meta's own published expectation and belongs in the label
 * rather than a tooltip: the first thing anyone asks on seeing "in review" is
 * how long, and a label that needs a hover to answer that is the wrong label.
 */
export function reviewChipLabel(summary) {
  if (!summary) return null;
  const { total, inReview, rejected, allInReview } = summary;

  if (rejected > 0 && inReview === 0) {
    return rejected === total
      ? `Meta rejected ${total === 1 ? "this ad" : `all ${total} ads`}`
      : `Meta rejected ${rejected} of ${total} ads`;
  }

  if (allInReview) {
    return total === 1
      ? "Meta is reviewing this ad, up to 24 hours"
      : `Meta is reviewing all ${total} ads, up to 24 hours`;
  }
  return `Meta is reviewing ${inReview} of ${total} ads, up to 24 hours`;
}
