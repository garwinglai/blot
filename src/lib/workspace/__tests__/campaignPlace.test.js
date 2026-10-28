import { describe, it, expect } from "vitest";
import { campaignView } from "../campaignPlace";
import { visit, EMPTY_TRAIL, placeKey } from "../panelTrail";

const at = (over) => campaignView({ tab: "campaign", view: "campaign", step: null, showBrief: false, ...over });
const place = (view) => ({ panel: "campaigns", data: { campaignId: "c1" }, convId: null, view });

describe("campaignView — a live campaign", () => {
  it("names each sub-view of the Campaign tab", () => {
    expect(at({ view: "campaign" }).label).toBe("Campaign");
    expect(at({ view: "adsets" }).label).toBe("Ad sets");
    expect(at({ view: "ads" }).label).toBe("Ads");
    expect(at({ view: "assets" }).label).toBe("Creatives");
  });

  it("names the tab when it is not the Campaign tab, and drops the sub-view", () => {
    expect(at({ tab: "report", view: "adsets" })).toEqual({ tab: "report", label: "Report" });
    expect(at({ tab: "setup", view: "ads" })).toEqual({ tab: "setup", label: "Campaign Setup" });
  });

  it("falls back to the Campaign tab's own view for anything unknown", () => {
    expect(at({ tab: "nonsense", view: "nonsense" })).toEqual({
      tab: "campaign", view: "campaign", label: "Campaign",
    });
  });
});

describe("campaignView — a draft brief", () => {
  const draft = (over) => campaignView({ showBrief: true, ...over });

  it("names each step of the builder rail", () => {
    expect(draft({ step: "plan" }).label).toBe("Campaign");
    expect(draft({ step: "strategy" }).label).toBe("Strategy");
    expect(draft({ step: "launch" }).label).toBe("Launch review");
  });

  it("counts the selected pane, and says which one", () => {
    expect(draft({ step: "adsets", adset: 1 })).toEqual({ step: "adsets", adset: 1, label: "Ad set 2" });
    expect(draft({ step: "creative", ad: 2 })).toEqual({ step: "creative", ad: 2, label: "Ad 3" });
  });

  it("carries ONLY the index its own step shows", () => {
    // Otherwise which ad set is selected would be part of the identity of every
    // Ads pane, and stepping back would open a pane never visited.
    expect(draft({ step: "creative", ad: 0, adset: 3 })).not.toHaveProperty("adset");
    expect(draft({ step: "adsets", adset: 0, ad: 3 })).not.toHaveProperty("ad");
  });

  it("treats a null step as the rail's root, matching defaultViewedStep", () => {
    expect(draft({ step: null })).toEqual({ step: "plan", label: "Campaign" });
  });

  it("falls back to the first pane when the URL holds no usable index", () => {
    expect(draft({ step: "adsets", adset: -1 }).adset).toBe(0);
    expect(draft({ step: "creative", ad: 1.5 }).ad).toBe(0);
  });
});

describe("the trail actually stacks these", () => {
  it("stacks a step for every move inside one campaign", () => {
    let t = visit(EMPTY_TRAIL, place(at({ view: "campaign" })));
    t = visit(t, place(at({ view: "adsets" })));
    t = visit(t, place(at({ view: "ads" })));
    t = visit(t, place(at({ tab: "report" })));
    expect(t.back).toHaveLength(3);
    expect(t.current.view.label).toBe("Report");
  });

  it("stacks a step for each ad set pane on the draft rail", () => {
    const one = place(campaignView({ showBrief: true, step: "adsets", adset: 0 }));
    const two = place(campaignView({ showBrief: true, step: "adsets", adset: 1 }));
    expect(placeKey(one)).not.toBe(placeKey(two));
    expect(visit(visit(EMPTY_TRAIL, one), two).back).toHaveLength(1);
  });

  it("does NOT stack a no-op — the same pane clicked twice is one place", () => {
    const same = place(at({ view: "adsets" }));
    expect(visit(visit(EMPTY_TRAIL, same), place(at({ view: "adsets" }))).back).toHaveLength(0);
  });

  it("ignores the label, so a copy change does not fragment the trail", () => {
    const a = place({ tab: "campaign", view: "adsets", label: "Ad sets" });
    const b = place({ tab: "campaign", view: "adsets", label: "Ad Sets (new copy)" });
    expect(placeKey(a)).toBe(placeKey(b));
  });
});
