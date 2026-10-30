/**
 * An audience or location card lands on an ad set and carries a change chat can carry out.
 */
import { describe, it, expect } from "vitest";
import { guardRecommendations as guardWithDrops } from "../guard";

// The cards that survive; the drop log is tested on its own below.
const guardRecommendations = (...args) => guardWithDrops(...args).actions;

const facts = {
  status: "ok", campaign_state: "active", economics: {},
  ad_sets: [{ ref: "adset:0", id: "AS_1", name: "Broad" }],
  ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:0" }],
};
const change = (c) => ({ summary: "s", budget: 0, audience: "", age_min: 0, age_max: 0, targets: [], ...c });

describe("guardRecommendations — ad-set edits", () => {
  it("keeps an audience_edit on an ad set with its change", () => {
    const out = guardRecommendations([{ action_type: "audience_edit", target_ref: "adset:0", why: "18-24 took 30% for 0 sales", change: change({ age_min: 25 }) }], facts, "C");
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ entityType: "adset", entityId: "AS_1", proposedValue: { summary: "s", age_min: 25 } });
  });

  it("drops one aimed at an ad, or with no change to carry out", () => {
    expect(guardRecommendations([{ action_type: "audience_edit", target_ref: "ad:0", why: "x", change: change({ age_min: 25 }) }], facts, "C")).toHaveLength(0);
    expect(guardRecommendations([{ action_type: "audience_edit", target_ref: "adset:0", why: "x", change: change({}) }], facts, "C")).toHaveLength(0);
    expect(guardRecommendations([{ action_type: "geo_edit", target_ref: "adset:0", why: "x", change: change({ targets: ["US", "US-TX"] }) }], facts, "C")).toHaveLength(0);
  });

  it("keeps a geo_edit with countries", () => {
    const out = guardRecommendations([{ action_type: "geo_edit", target_ref: "adset:0", why: "ships to US only", change: change({ targets: ["US"] }) }], facts, "C");
    expect(out[0].proposedValue.countries).toEqual(["US"]);
  });
});
