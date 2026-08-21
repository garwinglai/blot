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
 * The short label for the header chip.
 *
 * ⚠️ IT COUNTS, AND THE COUNT NEVER MOVES TO THE TOOLTIP. "Meta is reviewing
 * this campaign" reads as "nothing is running", which is wrong whenever even one
 * ad has cleared — and one clearing before the others is the normal case, not
 * the edge case. Naming the number is the whole difference between "wait" and
 * "two of these are already spending", so it has to survive being read at a
 * glance, without a hover.
 *
 * ⚠️ THE 24 HOURS MOVED TO reviewChipDetail AND THAT IS A REAL TRADE. It is
 * Meta's own published expectation and the first thing anyone asks on seeing
 * "in review", so putting it behind a hover costs something. It buys a chip
 * small enough to sit in the header without competing with the campaign name,
 * and the question it answers ("how long?") is a follow-up to the count rather
 * than a substitute for it. If the chip ever gets its own line back, the timing
 * belongs in the label again.
 */
export function reviewChipLabel(summary) {
  if (!summary) return null;
  const { total, inReview, rejected, allInReview } = summary;

  if (rejected > 0 && inReview === 0) {
    if (rejected < total) return `${rejected} of ${total} ads rejected`;
    return total === 1 ? "Ad rejected" : `All ${total} ads rejected`;
  }

  if (allInReview) return total === 1 ? "Ad in review" : `All ${total} ads in review`;
  return `${inReview} of ${total} ads in review`;
}

/**
 * The hover text behind the chip's help icon: what the state means, how long it
 * takes, and what the ads that aren't in it are doing.
 *
 * ⚠️ A REJECTION IS NOT A WAIT, HERE EITHER. The timing sentence exists only on
 * the review path. Folding "usually within 24 hours" into a rejection would have
 * someone waiting out a clock on an ad Meta has already refused, which is the
 * same bug whether it happens in a label or in a tooltip.
 */
export function reviewChipDetail(summary) {
  if (!summary) return null;
  const { total, inReview, rejected } = summary;

  if (rejected > 0 && inReview === 0) {
    const subject = rejected === 1 ? "This ad broke" : `These ${rejected} ads broke`;
    const verb = rejected === 1 ? "it cannot run" : "they cannot run";
    return `${subject} one of Meta's ad rules, so ${verb}. Open the Ads tab to see Meta's reason.`;
  }

  // Everything not in the queue is either already running or refused. Saying so
  // is the point: it turns "in review" from a stop sign into a partial state.
  const delivering = total - inReview - rejected;
  let detail = "Meta checks new ads before they can run, usually within 24 hours.";
  if (delivering > 0) {
    detail += ` ${delivering} ${delivering === 1 ? "ad is" : "ads are"} already delivering.`;
  }
  if (rejected > 0) {
    detail += ` ${rejected} ${rejected === 1 ? "was" : "were"} rejected and cannot run.`;
  }
  return detail;
}
