import { describe, it, expect } from "vitest";
import { funnelStages, audienceContext } from "../funnelStages";
import { displayCtr, formatCtr } from "../utils";

// The live ad set on 2026-08-20: 13 clicks of which only 8 went to the site,
// and Meta's two CTRs disagreeing by nearly 2 points.
const LIVE = {
  impressions: 273,
  reach: 240,
  frequency: 1.1375,
  clicks: 13,
  ctr: 4.761905,
  linkClicks: 8,
  linkCtr: 2.930403,
  actions: [
    { action_type: "link_click", value: "8" },
    { action_type: "landing_page_view", value: "3" },
    { action_type: "omni_landing_page_view", value: "3" },
    { action_type: "post_engagement", value: "9" },
  ],
};

describe("the click stage", () => {
  it("counts link clicks, not every click on the post", () => {
    const clicks = funnelStages(LIVE, "OUTCOME_LEADS").find((s) => s.key === "clicks");
    expect(clicks.value).toBe(8); // not 13
    expect(clicks.label).toBe("Link clicks");
  });
  it("uses Meta's published rate rather than dividing", () => {
    const clicks = funnelStages(LIVE, "OUTCOME_LEADS").find((s) => s.key === "clicks");
    expect(clicks.rate).toBeCloseTo(2.930403, 5);
    expect(clicks.computed).toBe(false);
  });
  it("flags the rates Meta does not publish as computed", () => {
    const lpv = funnelStages(LIVE, "OUTCOME_LEADS").find((s) => s.key === "landing");
    expect(lpv.computed).toBe(true);
    expect(lpv.rate).toBeCloseTo((3 / 8) * 100, 5); // off LINK clicks, not all 13
  });
});

describe("reach is context, never a stage", () => {
  it("keeps reach out of the funnel", () => {
    // impressions = reach x frequency, so a step between them is 1/frequency —
    // a drop-off where nobody dropped.
    const keys = funnelStages(LIVE, "OUTCOME_LEADS").map((s) => s.key);
    expect(keys).not.toContain("reach");
    expect(keys[0]).toBe("impressions");
  });
  it("returns reach and frequency separately for the caller to render", () => {
    expect(audienceContext(LIVE)).toEqual({ reach: 240, frequency: 1.1375 });
    expect(audienceContext({ impressions: 10 })).toBeNull();
  });
});

describe("the chain per objective", () => {
  it("runs impressions -> link clicks -> landing -> results for leads", () => {
    expect(funnelStages(LIVE, "OUTCOME_LEADS").map((s) => s.label))
      .toEqual(["Impressions", "Link clicks", "Landing page views", "Leads"]);
  });
  it("extends through the ecom stages for sales", () => {
    const sales = { ...LIVE, actions: [...LIVE.actions,
      { action_type: "view_content", value: "2" },
      { action_type: "add_to_cart", value: "1" }] };
    expect(funnelStages(sales, "OUTCOME_SALES").map((s) => s.label))
      .toEqual(["Impressions", "Link clicks", "Landing page views", "Content views", "Add to cart", "Purchases"]);
  });
  it("still ends on the objective's own metric at zero", () => {
    const last = funnelStages(LIVE, "OUTCOME_LEADS").at(-1);
    expect(last).toMatchObject({ label: "Leads", value: 0 });
  });
});

describe("displayCtr", () => {
  it("shows Meta's link CTR, the one Ads Manager shows", () => {
    expect(displayCtr(LIVE)).toBeCloseTo(2.930403, 5); // not 4.76
  });
  it("never substitutes the all-clicks rate for a missing link rate", () => {
    // 4.76% counts reactions and expands. Showing it under a link-CTR label
    // reports a click-through that did not happen.
    expect(displayCtr({ ctr: 4.76 })).toBeNull();
    expect(displayCtr(null)).toBeNull();
  });
});

describe("an ad nobody clicked through", () => {
  // Verbatim from Meta for ad 120249882056480214: one reaction, no link clicks,
  // and NO inline_link_click_ctr field at all — Meta omits it at zero.
  const NO_LINK_CLICKS = {
    impressions: 40,
    clicks: 1,
    ctr: 2.5,
    linkClicks: 0,
    actions: [],
  };

  it("reports 0%, never the all-clicks rate", () => {
    expect(displayCtr(NO_LINK_CLICKS)).toBe(0); // not 2.5
  });

  it("shows a real zero rather than a dash", () => {
    // The ad WAS served and nobody clicked through. That is a measurement.
    expect(formatCtr(NO_LINK_CLICKS)).toBe("0.00%");
  });

  it("says unknown only when it truly cannot tell", () => {
    expect(displayCtr({ ctr: 4.76 })).toBeNull();            // no link field at all
    expect(displayCtr({ impressions: 0, linkClicks: 0 })).toBeNull(); // never served
    expect(formatCtr({ ctr: 4.76 })).toBe("—");
  });

  it("keeps the funnel and the headline agreeing", () => {
    const clicks = funnelStages(NO_LINK_CLICKS, "OUTCOME_LEADS").find((s) => s.key === "clicks");
    expect(clicks.value).toBe(0);
    expect(clicks.rate).toBe(0);
  });
});
