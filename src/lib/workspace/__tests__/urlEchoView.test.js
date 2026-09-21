import { describe, it, expect } from "vitest";
import { EMPTY_TRAIL, EMPTY_PLACE, visit, land, stepBack, subjectKey } from "../panelTrail";
import { campaignView } from "../campaignPlace";

/**
 * The URL echo, reproduced as the reducer sequence WorkspaceContext actually
 * runs. A panel writing its own sub-state with replaceState re-enters the
 * restore effect, so this pair fires after every single click inside a campaign.
 */
const data = { campaignId: "c1", draftView: true };
const v = (step) => campaignView({ showBrief: true, step });
const restoreEffect = (t, keepView) =>
  land(t, { ...t.current, panel: "campaigns", data, view: keepView ? t.current.view : null });

describe("a panel's own replaceState must not erase the view it just recorded", () => {
  const walk = (keepView) => {
    let t = visit(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data });
    t = land(t, { ...t.current, view: v("plan") });
    t = restoreEffect(t, keepView);
    for (const step of ["strategy", "adsets", "creative"]) {
      t = visit(t, { ...t.current, view: v(step) });   // the click
      t = restoreEffect(t, keepView);                   // ?step= written to the URL
    }
    return t;
  };

  it("walks the rail back one step at a time", () => {
    const t = walk(true);
    expect(t.current.view.label).toBe("Ad 1");
    const one = stepBack(t);
    expect(one.entry.view.label).toBe("Ad set 1");
    const two = stepBack(one.trail);
    expect(two.entry.view.label).toBe("Strategy");
    const three = stepBack(two.trail);
    expect(three.entry.view.label).toBe("Campaign");
  });

  it("collapses the whole rail to its root when the echo nulls the view", () => {
    // The bug: every entry on the stack reads "nothing was open in here", so
    // Back replays the root however deep into the campaign the owner had gone.
    const t = walk(false);
    expect(stepBack(t).entry.view).toBeNull();
  });

  it("still stacks a step per click either way — only the destination was wrong", () => {
    expect(walk(false).back).toHaveLength(walk(true).back.length);
  });
});

describe("the live rule, as WorkspaceContext now applies it", () => {
  // Both writers (the URL restore effect and applyPanel) share this rule.
  const keepIfStaying = (t, panel, next) => {
    const base = t.current || EMPTY_PLACE;
    const staying = base.panel === panel && subjectKey({ data: next }) === subjectKey(base);
    return land(t, { ...base, panel, data: next, view: staying ? base.view : null });
  };

  it("keeps the view when the URL echo describes the same campaign", () => {
    let t = land(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data, view: v("adsets") });
    t = keepIfStaying(t, "campaigns", { ...data, tab: "campaign" });
    expect(t.current.view.label).toBe("Ad set 1");
  });

  it("drops it when the link lands on a DIFFERENT campaign", () => {
    // Otherwise campaign A's pane seeds campaign B, which remounts on the id and
    // reads this entry as its opening state.
    let t = land(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data, view: v("adsets") });
    t = keepIfStaying(t, "campaigns", { campaignId: "c2", draftView: true });
    expect(t.current.view).toBeNull();
  });

  it("drops it when the panel changes", () => {
    let t = land(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data, view: v("adsets") });
    t = keepIfStaying(t, "research", {});
    expect(t.current.view).toBeNull();
  });

  it("drops it when the Campaigns list switches tab", () => {
    let t = land(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data, view: v("adsets") });
    t = keepIfStaying(t, "campaigns", { listTab: "drafts" });
    expect(t.current.view).toBeNull();
  });
});

describe("a step across campaigns survives the remount", () => {
  /**
   * CampaignsPanel keys the detail on campaignId, so this step unmounts the
   * component that would have replayed it. The seed has to come off the trail.
   */
  it("leaves currentPlace holding the pane the step landed on", () => {
    let t = land(EMPTY_TRAIL, { ...EMPTY_PLACE, panel: "campaigns", data, view: v("adsets") });
    t = visit(t, { ...t.current, data: { campaignId: "c2", draftView: true }, view: null });
    t = land(t, { ...t.current, view: v("launch") });

    const moved = stepBack(t);
    // What the remounted panel reads instead of the stale ?step= in the URL.
    expect(moved.trail.current.view.label).toBe("Ad set 1");
    expect(moved.trail.current.data.campaignId).toBe("c1");
  });
});
