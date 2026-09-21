import { describe, it, expect } from "vitest";
import { describePlace } from "../placeLabel";

const here = (over = {}) => ({ panel: null, data: {}, convId: null, view: null, ...over });

describe("describePlace", () => {
  it("says nothing for nowhere", () => {
    expect(describePlace(null, here())).toBe("");
  });

  /**
   * The whole point of taking `current`: three of the four kinds of step land on
   * the panel the owner is already looking at, so naming the destination would
   * put the word "Creatives" on a button that does not leave Creatives.
   */
  describe("it names what changes", () => {
    it("names another chat above everything else that moved with it", () => {
      const to = here({ panel: "campaigns", convId: "c1", view: { label: "“socks”" } });
      const from = here({ panel: "research", convId: "c2" });
      expect(describePlace(to, from)).toBe("a previous chat");
    });

    it("names the panel when the panel is what changed", () => {
      expect(describePlace(here({ panel: "research" }), here({ panel: "products" })))
        .toBe("Competitor ads");
    });

    it("names the chat when the step closes the panel", () => {
      expect(describePlace(here({ panel: null }), here({ panel: "research" })))
        .toBe("the chat");
    });

    it("lets a panel label its own step when only the view changed", () => {
      const to = here({ panel: "research", view: { term: "socks", label: "“merino wool”" } });
      const from = here({ panel: "research", view: { term: "wool" } });
      expect(describePlace(to, from)).toBe("“merino wool”");
    });

    it("names a sub-view a panel has words for", () => {
      const to = here({ panel: "campaigns", data: { listTab: "drafts" } });
      const from = here({ panel: "campaigns", data: { listTab: "live" } });
      expect(describePlace(to, from)).toBe("Drafts");
    });

    it("names a draft and a live campaign differently", () => {
      const from = here({ panel: "campaigns" });
      expect(describePlace(here({ panel: "campaigns", data: { campaignId: "x" } }), from))
        .toBe("that campaign");
      expect(describePlace(here({ panel: "campaigns", data: { campaignId: "x", draftView: true } }), from))
        .toBe("that draft");
    });
  });

  it("falls back to the panel rather than saying nothing useful", () => {
    // An unlisted sub-view of a panel with no view label: the panel name is never
    // wrong, only less specific.
    expect(describePlace(here({ panel: "brandkit", data: { tab: "voice" } }), here({ panel: "brandkit" })))
      .toBe("Brand");
  });

  it("does not crash on a panel id it has never heard of", () => {
    expect(describePlace(here({ panel: "somethingnew" }), here())).toBe("the panel");
  });
});

describe("a campaign's own tabs vs the campaign itself", () => {
  const inCampaign = (id, view) => ({
    panel: "campaigns", convId: null, data: { campaignId: id }, view,
  });

  it("names the tab when the move stays inside the campaign", () => {
    const here = inCampaign("c1", { tab: "campaign", view: "ads", label: "Ads" });
    const back = inCampaign("c1", { tab: "campaign", view: "adsets", label: "Ad sets" });
    expect(describePlace(back, here)).toBe("Ad sets");
  });

  it("names the campaign, NOT the tab, when the move leaves it", () => {
    // "Back to Ad sets" would hide the part that matters: it is a different
    // campaign's ad sets.
    const here = inCampaign("c2", { tab: "campaign", view: "ads", label: "Ads" });
    const back = inCampaign("c1", { tab: "campaign", view: "adsets", label: "Ad sets" });
    expect(describePlace(back, here)).toBe("that campaign");
  });

  it("still names the panel when the move leaves the campaign panel entirely", () => {
    const here = inCampaign("c1", { tab: "campaign", view: "ads", label: "Ads" });
    const back = { panel: "research", convId: null, data: {}, view: null };
    expect(describePlace(back, here)).toBe("Competitor ads");
  });
});
