import { describe, it, expect } from "vitest";
import { actionsForStatus, CAMPAIGN_ACTIONS } from "../statusOptions";

const keys = (s) => actionsForStatus(s).map((a) => a.key);

describe("actionsForStatus", () => {
  // ⚠️ THREE STATES, NOT TWO. Pushed-but-never-started and ran-and-stopped both
  // mean not delivering, and both need a button — but "Go live" on a campaign
  // with spend behind it is wrong, and the first start also has to activate ad
  // sets and ads, which a resume must not do.
  it("offers Go live only before a campaign has ever run", () => {
    expect(keys("in_meta_drafts")).toEqual(["go_live"]);
  });

  it("offers Resume once it has run and stopped", () => {
    expect(keys("paused")).toEqual(["resume"]);
  });

  it("offers Pause while it is running", () => {
    expect(keys("live")).toEqual(["pause"]);
    // `idle` is live-but-not-spending: still running, so stopping is the action.
    expect(keys("idle")).toEqual(["pause"]);
  });

  it("offers nothing when there is nothing on Meta", () => {
    for (const s of ["draft", "planning", "completed", "", null, undefined]) {
      expect(keys(s)).toEqual([]);
    }
  });

  /**
   * ⚠️ EVERY ONE OF THESE MOVES MONEY and none is undone by pressing the button
   * again — a resumed campaign has already spent, a paused one has already
   * stopped collecting. So each needs a confirmation the person can read, in
   * money terms rather than platform terms.
   */
  it("gives every action a title, a plain-English consequence and a confirm", () => {
    for (const a of Object.values(CAMPAIGN_ACTIONS)) {
      expect(a.title).toMatch(/\S/);
      expect(a.confirm).toMatch(/\S/);
      expect(a.body).toMatch(/spend|deliver/i);
    }
  });

  it("names the resume button and its modal the way the owner asked for it", () => {
    expect(CAMPAIGN_ACTIONS.resume.label).toBe("Resume campaign");
    expect(CAMPAIGN_ACTIONS.resume.title).toBe("Resume campaign");
  });
});
