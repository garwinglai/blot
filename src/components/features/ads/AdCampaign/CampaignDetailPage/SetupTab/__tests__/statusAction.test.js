import { describe, it, expect } from "vitest";
import { statusAction } from "../SetupStatusControl";

describe("statusAction", () => {
  it("offers Pause on a running entity", () => {
    expect(statusAction({ configuredStatus: "ACTIVE", effectiveStatus: "ACTIVE" })).toEqual({ kind: "pause" });
  });

  it("offers Resume on a paused entity", () => {
    expect(statusAction({ configuredStatus: "PAUSED", effectiveStatus: "PAUSED" })).toEqual({ kind: "resume" });
  });

  describe("the case this exists for: a parent is what is paused", () => {
    // Verified live: with the campaign paused, its ad set and all three ads report
    // configured ACTIVE / effective CAMPAIGN_PAUSED. Driving the button off effectiveStatus
    // would offer "Resume" on entities already switched on — the click succeeds on Meta,
    // changes nothing visible, and reads as a broken product.
    it("shows no button when the campaign is holding an ad set down", () => {
      expect(statusAction({ configuredStatus: "ACTIVE", effectiveStatus: "CAMPAIGN_PAUSED" }))
        .toEqual({ kind: "held", parent: "campaign" });
    });

    it("shows no button when the ad set is holding an ad down", () => {
      expect(statusAction({ configuredStatus: "ACTIVE", effectiveStatus: "ADSET_PAUSED" }))
        .toEqual({ kind: "held", parent: "adset" });
    });

    it("still offers Resume when the entity itself is the one paused", () => {
      // Its own switch is off, so this IS the thing to touch — not a parent problem.
      expect(statusAction({ configuredStatus: "PAUSED", effectiveStatus: "CAMPAIGN_PAUSED" }))
        .toEqual({ kind: "resume" });
    });
  });

  it("offers nothing for states Meta will not let us flip", () => {
    for (const s of ["PENDING_REVIEW", "DISAPPROVED", "ARCHIVED", "DELETED", "IN_PROCESS"]) {
      expect(statusAction({ configuredStatus: s, effectiveStatus: s }).kind, s).toBe("none");
    }
  });

  it("falls back to `status` when configuredStatus is absent, and never throws", () => {
    expect(statusAction({ status: "ACTIVE" }).kind).toBe("none"); // no configured switch to flip
    expect(statusAction({}).kind).toBe("none");
    expect(statusAction(null).kind).toBe("none");
  });
});
