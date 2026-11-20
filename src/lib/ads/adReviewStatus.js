/**
 * Whether Meta is still reviewing an ad, and what to tell the owner about it.
 *
 * ⚠️ Review is an ad-level fact only. A live campaign mid-review shows campaign
 * ACTIVE, ad set ACTIVE, and some ads PENDING_REVIEW while others deliver —
 * there is no such thing as "the campaign is in review". A campaign-level
 * "Meta is reviewing this campaign" would tell someone whose ads are already
 * spending that nothing is happening yet.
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
 * ⚠️ The count stays in the label, not the tooltip. "Meta is reviewing this
 * campaign" reads as "nothing is running", which is wrong once even one ad has
 * cleared — the normal case, not the edge case. Naming the number is what makes
 * "two of these are already spending" readable at a glance, without a hover.
 *
 * The 24-hour estimate lives in reviewChipDetail, the line shown under the chip.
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
 * The line shown under the chip: what the state means, how long it takes, what
 * happens next, and what the ads that aren't in it are doing. Shown, not hovered:
 * owners read "in review" as "broken" when the why sits behind an icon.
 *
 * ⚠️ A rejection is not a wait, here either. The timing sentence exists only on
 * the review path — folding "usually within 24 hours" into a rejection would
 * have someone waiting out a clock on an ad Meta has already refused.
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
  // "Notify" is the bell: the hourly review sync writes one notification when the
  // last ad clears (services/meta/campaigns/syncAdReview). It is in-app only, so the
  // copy says nothing about email.
  let detail = "Your ads are on Meta, and Meta is checking them before they can run. "
    + "This usually takes 24 hours or less. We'll notify you when they're live.";
  if (delivering > 0) {
    detail += ` ${delivering} ${delivering === 1 ? "ad is" : "ads are"} already running.`;
  }
  if (rejected > 0) {
    detail += ` ${rejected} ${rejected === 1 ? "was" : "were"} rejected and cannot run.`;
  }
  return detail;
}
