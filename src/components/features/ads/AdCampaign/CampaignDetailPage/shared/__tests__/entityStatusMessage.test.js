import { describe, it, expect } from "vitest";
import { statusToastFor, isSwitchedOn } from "../entityStatusMessage";

const on = (level, effectiveStatus) =>
  statusToastFor({ level, requested: "ACTIVE", effectiveStatus });

describe("statusToastFor", () => {
  /**
   * ⚠️ THE WHOLE POINT. Meta stores the switch and the delivery separately, and
   * turning something on under a paused parent moves the first without moving
   * the second. A flat "it's live" here would be a false report about money.
   */
  it("never claims delivery when an ancestor is holding it", () => {
    const ad = on("ad", "ADSET_PAUSED");
    expect(ad.tone).toBe("warn");
    expect(ad.message).toMatch(/ad set is paused/i);
    expect(ad.message).not.toMatch(/is live/i);

    const adset = on("adset", "CAMPAIGN_PAUSED");
    expect(adset.tone).toBe("warn");
    expect(adset.message).toMatch(/campaign is paused/i);
  });

  // The same effective_status means different things at different levels: on a
  // campaign node CAMPAIGN_PAUSED is Meta stopping it, not an ancestor.
  it("phrases the blocker for the level it happened at", () => {
    expect(on("campaign", "CAMPAIGN_PAUSED").message).toMatch(/Meta has it paused/i);
    expect(on("campaign", "ADSET_PAUSED").message).toMatch(/its ad sets are paused/i);
  });

  it("says a review or a setup is still running rather than calling it live", () => {
    for (const s of ["PENDING_REVIEW", "PREAPPROVED", "IN_PROCESS"]) {
      const t = on("ad", s);
      expect(t.tone).toBe("warn");
      expect(t.message).not.toMatch(/spending/i);
    }
  });

  it("names a disapproval instead of confirming the switch", () => {
    const t = on("ad", "DISAPPROVED");
    expect(t.tone).toBe("warn");
    expect(t.message).toMatch(/disapproved/i);
  });

  it("only says live and spending when Meta says ACTIVE", () => {
    const t = on("adset", "ACTIVE");
    expect(t.tone).toBe("default");
    expect(t.message).toMatch(/live and spending/i);
  });

  // If Meta answers with a status we don't have a sentence for, we still know
  // the write succeeded — so claim that and nothing more.
  it("falls back to the one fact it can stand behind", () => {
    expect(on("ad", null).message).toBe("Ad is on.");
    expect(on("ad", "SOMETHING_NEW").message).toBe("Ad is on.");
  });

  it("confirms a pause in money terms", () => {
    const t = statusToastFor({ level: "adset", requested: "PAUSED", effectiveStatus: "PAUSED" });
    expect(t.tone).toBe("default");
    expect(t.message).toMatch(/stops spending/i);
  });

  // House style: no em dashes or semicolons in copy the owner reads.
  it("writes in plain sentences", () => {
    const all = [
      ...["ACTIVE", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "PENDING_REVIEW", "DISAPPROVED", "WITH_ISSUES", null]
        .map((s) => on("ad", s)),
      statusToastFor({ level: "ad", requested: "PAUSED", effectiveStatus: "PAUSED" }),
    ];
    for (const t of all) {
      expect(t.message).not.toMatch(/[—;]/);
      expect(t.message).toMatch(/\S/);
    }
  });
});

describe("isSwitchedOn", () => {
  /**
   * ⚠️ READS configured_status ONLY. Wire a toggle to effective_status and an
   * ad set under a paused campaign reports CAMPAIGN_PAUSED right after being
   * switched on, so the switch snaps back off and never sticks however many
   * times it is clicked.
   */
  it("reads the switch, not the delivery", () => {
    expect(isSwitchedOn({ configuredStatus: "ACTIVE", effectiveStatus: "CAMPAIGN_PAUSED" })).toBe(true);
    expect(isSwitchedOn({ configuredStatus: "PAUSED", effectiveStatus: "PAUSED" })).toBe(false);
    expect(isSwitchedOn(null)).toBe(false);
    expect(isSwitchedOn({})).toBe(false);
  });
});
