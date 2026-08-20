import { describe, it, expect } from "vitest";
import { actionsForStatus, controlKeyFor, CAMPAIGN_ACTIONS } from "../statusOptions";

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

  /**
   * ⚠️ THE CONTROL IS A SWITCH, SO `title` IS THE ONLY NAME IT HAS. It is the
   * toggle's accessible label as well as the confirmation's heading, and the
   * switch sits above a page of per-ad-set and per-ad switches — so a bare
   * "Resume" would leave a screen reader announcing a control whose subject you
   * could only infer from where it happens to be.
   */
  it("names what the switch acts on, not just the verb", () => {
    expect(CAMPAIGN_ACTIONS.resume.title).toBe("Resume campaign");
    expect(CAMPAIGN_ACTIONS.pause.title).toBe("Pause campaign");
  });

  // Nothing renders a button label anymore, and a leftover one would be a
  // second name for this action that no surface shows.
  it("keeps no dead button text", () => {
    for (const a of Object.values(CAMPAIGN_ACTIONS)) {
      expect(a.label).toBeUndefined();
      expect(a.busyLabel).toBeUndefined();
    }
  });
});

describe("controlKeyFor", () => {
  /**
   * ⚠️ THE SWITCH READS INTENT, THE DOT READS DELIVERY. Meta parks a
   * just-activated campaign in PENDING_REVIEW / IN_PROCESS, which the display
   * mapping calls "Draft" — a state that offers no action at all. Keyed on
   * delivery, the one control that stops a campaign spending vanished for the
   * whole review window, right after the moment it was most likely wanted.
   */
  it("keeps offering Pause while Meta is still reviewing an activated campaign", () => {
    for (const effective of ["PENDING_REVIEW", "IN_PROCESS", "PREAPPROVED"]) {
      const key = controlKeyFor({ configuredStatus: "ACTIVE", status: "Draft", effectiveStatus: effective }, "2026-01-01");
      expect(keys(key)).toEqual(["pause"]);
    }
  });

  /**
   * ⚠️ AND THE OTHER DIRECTION. An ACTIVE campaign whose ad sets are paused
   * reports ADSET_PAUSED, which displays as "Paused" — so the button offered to
   * resume a campaign that was already running.
   */
  it("does not offer Resume on a campaign that is already switched on", () => {
    const key = controlKeyFor({ configuredStatus: "ACTIVE", status: "Paused", effectiveStatus: "ADSET_PAUSED" }, "2026-01-01");
    expect(keys(key)).toEqual(["pause"]);
  });

  it("tells never-started apart from ran-and-stopped", () => {
    const off = { configuredStatus: "PAUSED", status: "Paused" };
    expect(controlKeyFor(off, null)).toBe("in_meta_drafts");
    expect(controlKeyFor(off, "2026-01-01")).toBe("paused");
  });

  // Archived and deleted are removals. Nothing on this bar restarts them.
  it("offers nothing on a removed campaign", () => {
    for (const configured of ["ARCHIVED", "DELETED"]) {
      expect(keys(controlKeyFor({ configuredStatus: configured }, "2026-01-01"))).toEqual([]);
    }
  });

  // The plan brief passes the DB row, which has no Meta fields at all.
  it("falls back to the row's own status when Meta has not been read", () => {
    expect(controlKeyFor({ status: "paused" }, "2026-01-01")).toBe("paused");
    expect(controlKeyFor({ status: "paused" }, null)).toBe("in_meta_drafts");
    expect(keys(controlKeyFor({ status: "draft" }, null))).toEqual([]);
    expect(controlKeyFor(null, null)).toBe("");
  });
});
