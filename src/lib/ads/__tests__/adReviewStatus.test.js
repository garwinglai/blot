import { describe, it, expect } from "vitest";
import { summarizeAdReview, reviewChipLabel, isAwaitingReview } from "../adReviewStatus";

const ad = (effectiveStatus) => ({ effectiveStatus });
const label = (ads) => reviewChipLabel(summarizeAdReview(ads));

describe("summarizeAdReview", () => {
  /**
   * ⚠️ THE CASE THE WHOLE THING EXISTS FOR, taken from a live probe: campaign
   * ACTIVE, ad set ACTIVE, and one of three ads PENDING_REVIEW while the other
   * two deliver. There is no campaign-level review status to read, so a chip
   * driven off the campaign would report nothing in review while an ad sat
   * queued — and a chip saying "Meta is reviewing this campaign" would tell
   * someone whose other two ads are already spending that nothing is running.
   */
  it("counts the ads in review, not the campaign", () => {
    const s = summarizeAdReview([ad("ACTIVE"), ad("PENDING_REVIEW"), ad("ACTIVE")]);
    expect(s).toEqual({ total: 3, inReview: 1, rejected: 0, allInReview: false });
    expect(label([ad("ACTIVE"), ad("PENDING_REVIEW"), ad("ACTIVE")]))
      .toBe("Meta is reviewing 1 of 3 ads, up to 24 hours");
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
    expect(label([ad("PENDING_REVIEW"), ad("PENDING_REVIEW")]))
      .toBe("Meta is reviewing all 2 ads, up to 24 hours");
    expect(label([ad("PENDING_REVIEW")]))
      .toBe("Meta is reviewing this ad, up to 24 hours");
  });

  /**
   * ⚠️ A REJECTION IS NOT A WAIT. Time does not fix it, so it must never be
   * folded into "up to 24 hours" — that would have someone waiting out a clock
   * on an ad Meta has already refused.
   */
  it("never puts a clock on a rejection", () => {
    expect(label([ad("DISAPPROVED"), ad("ACTIVE"), ad("ACTIVE")]))
      .toBe("Meta rejected 1 of 3 ads");
    expect(label([ad("DISAPPROVED")])).toBe("Meta rejected this ad");
    expect(label([ad("DISAPPROVED"), ad("DISAPPROVED")])).toBe("Meta rejected all 2 ads");
    for (const l of [
      label([ad("DISAPPROVED")]),
      label([ad("DISAPPROVED"), ad("ACTIVE")]),
    ]) {
      expect(l).not.toMatch(/24 hours/);
    }
  });

  // Still queued AND something rejected: the wait is the actionable half, and
  // the rejected ad surfaces on its own row in the Ads table.
  it("leads with the wait when both are true", () => {
    expect(label([ad("PENDING_REVIEW"), ad("DISAPPROVED"), ad("ACTIVE")]))
      .toBe("Meta is reviewing 1 of 3 ads, up to 24 hours");
  });

  // House style: no em dashes or semicolons in copy the owner reads.
  it("writes in plain sentences", () => {
    const all = [
      label([ad("PENDING_REVIEW"), ad("ACTIVE")]),
      label([ad("PENDING_REVIEW")]),
      label([ad("DISAPPROVED"), ad("ACTIVE")]),
    ];
    for (const l of all) {
      expect(l).toMatch(/\S/);
      expect(l).not.toMatch(/[—;]/);
    }
  });
});
