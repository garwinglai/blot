import { describe, it, expect } from "vitest";
import { guardRecommendations } from "../guard";

// A live campaign with one ad set and one ad under it.
const baseFacts = (overrides = {}) => ({
  status: "ok",
  campaign_state: "active",
  economics: {},
  ad_sets: [{ ref: "adset:0", id: "AS_1", isLearning: false }],
  ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:0", impressions: 5000 }],
  ...overrides,
});

describe("guardRecommendations — creative-add lands on the ad set", () => {
  it("resolves a refresh_creative targeting an AD to that ad's parent ad set", () => {
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "ad:0", why: "frequency climbing, creative fatiguing" }],
      baseFacts(),
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    expect(out[0].actionType).toBe("refresh_creative");
    expect(out[0].entityType).toBe("adset"); // not "ad" — propose_creative needs the landing ad set
    expect(out[0].entityId).toBe("AS_1");
  });

  it("falls back to the only ad set when refresh_creative has no target_ref", () => {
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: null, why: "add a fresh angle" }],
      baseFacts(),
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_1");
  });

  it("drops refresh_creative when no landing ad set can be resolved (ambiguous)", () => {
    const facts = baseFacts({
      ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
      ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:9", impressions: 5000 }], // parent missing + 2 ad sets
    });
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "ad:0", why: "..." }],
      facts,
      "CAMP_1",
    );
    expect(out).toHaveLength(0);
  });

  it("leaves a refresh_creative that already targets an ad set on that ad set", () => {
    const facts = baseFacts({
      ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
    });
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "adset:1", why: "..." }],
      facts,
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_2");
  });
});
