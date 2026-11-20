import { describe, it, expect } from "vitest";
import { summarizeAdReview, reviewChipLabel, reviewChipDetail, isAwaitingReview } from "../adReviewStatus";

const ad = (effectiveStatus) => ({ effectiveStatus });
const label = (ads) => reviewChipLabel(summarizeAdReview(ads));
const detail = (ads) => reviewChipDetail(summarizeAdReview(ads));

describe("summarizeAdReview", () => {
  /**
   * ⚠️ The case this exists for: campaign ACTIVE, ad set ACTIVE, and one of
   * three ads PENDING_REVIEW while the other two deliver. There is no
   * campaign-level review status to read, so a chip driven off the campaign
   * would report nothing in review while an ad sat queued — and a chip saying
   * "Meta is reviewing this campaign" would tell someone whose other two ads
   * are already spending that nothing is running.
   */
  it("counts the ads in review, not the campaign", () => {
    const s = summarizeAdReview([ad("ACTIVE"), ad("PENDING_REVIEW"), ad("ACTIVE")]);
    expect(s).toEqual({ total: 3, inReview: 1, rejected: 0, allInReview: false });
    // The count is the load-bearing half and stays in the visible label; the
    // timing lives behind the help icon now.
    expect(label([ad("ACTIVE"), ad("PENDING_REVIEW"), ad("ACTIVE")])).toBe("1 of 3 ads in review");
    expect(detail([ad("ACTIVE"), ad("PENDING_REVIEW"), ad("ACTIVE")])).toMatch(/24 hours/);
  });

  // Meta reviews at creation, even while everything is paused, so all three of
  // these mean "still queued" — their absence is what marks an ad as cleared.
  it("treats every one of Meta's waiting states as in review", () => {
    for (const s of ["PENDING_REVIEW", "IN_PROCESS", "PREAPPROVED"]) {
      expect(isAwaitingReview(ad(s))).toBe(true);
    }
    for (const s of ["ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "WITH_ISSUES"]) {
      expect(isAwaitingReview(ad(s))).toBe(false);
    }
  });

  // Raw Meta nodes use snake_case; transformed ones camelCase. Both reach this.
  it("reads either shape of the status field", () => {
    expect(isAwaitingReview({ effective_status: "PENDING_REVIEW" })).toBe(true);
    expect(isAwaitingReview({ effectiveStatus: "PENDING_REVIEW" })).toBe(true);
  });

  /**
   * Nothing to say is said by saying nothing. The chip has to disappear on its
   * own once review clears, or it sits there claiming a wait that ended.
   */
  it("returns null when there is nothing to report", () => {
    expect(summarizeAdReview([ad("ACTIVE"), ad("PAUSED")])).toBeNull();
    expect(summarizeAdReview([])).toBeNull();
    expect(summarizeAdReview(null)).toBeNull();
    expect(reviewChipLabel(null)).toBeNull();
  });

  it("says all when it is all of them, and stays singular for one ad", () => {
    expect(label([ad("PENDING_REVIEW"), ad("PENDING_REVIEW")])).toBe("All 2 ads in review");
    expect(label([ad("PENDING_REVIEW")])).toBe("Ad in review");
  });

  /**
   * ⚠️ A rejection is not a wait. Time does not fix it, so it must never be
   * folded into "up to 24 hours" — that would have someone waiting out a clock
   * on an ad Meta has already refused.
   */
  it("never puts a clock on a rejection", () => {
    expect(label([ad("DISAPPROVED"), ad("ACTIVE"), ad("ACTIVE")])).toBe("1 of 3 ads rejected");
    expect(label([ad("DISAPPROVED")])).toBe("Ad rejected");
    expect(label([ad("DISAPPROVED"), ad("DISAPPROVED")])).toBe("All 2 ads rejected");
    // ⚠️ The guard has to cover the tooltip too. The timing lives behind the
    // help icon, so this is the surface where a clock could wrongly appear on
    // something time does not fix.
    for (const text of [
      label([ad("DISAPPROVED")]),
      label([ad("DISAPPROVED"), ad("ACTIVE")]),
      detail([ad("DISAPPROVED")]),
      detail([ad("DISAPPROVED"), ad("ACTIVE")]),
      detail([ad("DISAPPROVED"), ad("DISAPPROVED")]),
    ]) {
      expect(text).not.toMatch(/24 hours/);
    }
  });

  // The detail has to answer "how long" and say what the ads not in the queue
  // are doing, since the label itself no longer carries that.
  it("explains the wait and accounts for every other ad", () => {
    expect(detail([ad("PENDING_REVIEW"), ad("ACTIVE"), ad("ACTIVE")]))
      .toBe("Your ads are on Meta, and Meta is checking them before they can run. This usually takes 24 hours or less. We'll notify you when they're live. 2 ads are already running.");
    expect(detail([ad("PENDING_REVIEW"), ad("ACTIVE")]))
      .toBe("Your ads are on Meta, and Meta is checking them before they can run. This usually takes 24 hours or less. We'll notify you when they're live. 1 ad is already running.");
    // Nothing has cleared, so there is no "already delivering" clause to add.
    expect(detail([ad("PENDING_REVIEW"), ad("PENDING_REVIEW")]))
      .toBe("Your ads are on Meta, and Meta is checking them before they can run. This usually takes 24 hours or less. We'll notify you when they're live.");
    // Queued AND rejected: both get accounted for, the rejection without a clock.
    expect(detail([ad("PENDING_REVIEW"), ad("DISAPPROVED"), ad("ACTIVE")]))
      .toBe("Your ads are on Meta, and Meta is checking them before they can run. This usually takes 24 hours or less. We'll notify you when they're live. 1 ad is already running. 1 was rejected and cannot run.");
    expect(detail(null)).toBeNull();
  });

  // Still queued AND something rejected: the wait is the actionable half, and
  // the rejected ad surfaces on its own row in the Ads table.
  it("leads with the wait when both are true", () => {
    expect(label([ad("PENDING_REVIEW"), ad("DISAPPROVED"), ad("ACTIVE")]))
      .toBe("1 of 3 ads in review");
  });

  // House style: no em dashes or semicolons in copy the owner reads.
  it("writes in plain sentences", () => {
    const all = [
      label([ad("PENDING_REVIEW"), ad("ACTIVE")]),
      label([ad("PENDING_REVIEW")]),
      label([ad("DISAPPROVED"), ad("ACTIVE")]),
      detail([ad("PENDING_REVIEW"), ad("ACTIVE")]),
      detail([ad("PENDING_REVIEW")]),
      detail([ad("DISAPPROVED"), ad("ACTIVE")]),
    ];
    for (const l of all) {
      expect(l).toMatch(/\S/);
      expect(l).not.toMatch(/[—;]/);
    }
  });
});
