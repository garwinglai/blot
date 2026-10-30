import { describe, it, expect } from "vitest";
import { nameRefs, guardRecommendations as guardWithDrops } from "../guard";

// The cards that survive; the drop log is tested on its own below.
const guardRecommendations = (...args) => guardWithDrops(...args).actions;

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

  it("drops refresh_creative when its ad's parent ad set can't be matched on a multi-ad-set campaign", () => {
    // ⚠️ THIS ONCE SURVIVED WITH A FLAG THAT ASKED THE OWNER WHICH AD SET, and before that it
    // was dropped in silence. Owner's call (2026-10-28): which ad set is Blot's decision, so
    // placeCreative asks Blot before the guard runs. Reaching here unplaced means that ask
    // failed, and a card that cannot say where the ad goes is not shown.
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

describe("guardRecommendations — linked groups survive whole or not at all", () => {
  // Consolidation, the move that forced grouping: pause the starved ad set AND move its
  // budget to the survivor. Either half alone is worse than neither.
  const twoAdSets = () => ({
    status: "ok",
    campaign_state: "active",
    economics: { breakeven_cpa_cents: 3000 },
    ad_sets: [
      { ref: "adset:0", id: "AS_KEEP", isLearning: false, conversions: 40, spend: 60000 },
      { ref: "adset:1", id: "AS_CUT", isLearning: false, conversions: 20, spend: 50000 },
    ],
    ads: [],
  });
  const pair = () => [
    { action_type: "kill_adset", target_ref: "adset:1", why: "starved at 7% of the bar", group_id: "pool", priority_rank: 2 },
    { action_type: "scale_budget", target_ref: "adset:0", why: "absorb the freed budget", group_id: "pool", priority_rank: 1 },
  ];

  it("keeps both members when both pass every gate", () => {
    const out = guardRecommendations(pair(), twoAdSets(), "CAMP_1");
    expect(out).toHaveLength(2);
    expect(out.every((a) => a.signalData.group_id === "pool")).toBe(true);
  });

  it("drops the WHOLE group when one member cannot run", () => {
    // The pause names an ad set that is not there, so it drops. The budget raise would sail
    // through on its own, and would then argue, in its own `why`, for pooling two ad sets that
    // are both still running. That card must not ship alone.
    const recs = pair();
    recs[0].target_ref = "adset:7";
    const { actions, drops } = guardWithDrops(recs, twoAdSets(), "CAMP_1");
    expect(actions).toHaveLength(0);
    expect(drops.map((d) => d.rule)).toEqual(["unknown_target", "broken_group"]);
  });

  it("drops a group the model only ever emitted one member for", () => {
    const out = guardRecommendations(
      [{ action_type: "scale_budget", target_ref: "adset:0", why: "half a plan", group_id: "pool" }],
      twoAdSets(),
      "CAMP_1",
    );
    expect(out).toHaveLength(0);
  });

  it("leaves ungrouped moves completely alone", () => {
    const out = guardRecommendations(
      [{ action_type: "scale_budget", target_ref: "adset:0", why: "winner", group_id: "" }],
      twoAdSets(),
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    expect(out[0].signalData.group_id).toBeNull();
  });

  it("does not let one broken group take an unrelated one down with it", () => {
    const facts = twoAdSets();
    const broken = pair();
    broken[0].target_ref = "adset:7";
    const out = guardRecommendations(
      [...broken,
        { action_type: "kill_ad", target_ref: "ad:0", why: "loser", group_id: "other", priority_rank: 3 },
        { action_type: "reduce_budget", target_ref: null, why: "trim", group_id: "other", priority_rank: 4 }],
      { ...facts, ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:0", impressions: 9000, conversions: 15, spend: 40000 }] },
      "CAMP_1",
    );
    expect(out.map((a) => a.signalData.group_id).sort()).toEqual(["other", "other"]);
  });
});

describe("guardRecommendations — a creative-add always lands in a named ad set", () => {
  const twoSets = () => ({
    status: "ok", campaign_state: "active", economics: {},
    ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
    ads: [],
  });

  it("never keeps a campaign-level refresh_creative on a campaign with several ad sets", () => {
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: null, why: "nothing fresh is in test" }],
      twoSets(),
      "CAMP_1",
    );
    expect(out).toHaveLength(0);
  });

  it("lands a campaign-level refresh_creative in the only ad set there is", () => {
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: null, why: "nothing fresh is in test" }],
      { ...twoSets(), ad_sets: [{ ref: "adset:0", id: "AS_1" }] },
      "CAMP_1",
    );
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_1");
  });

  it("anchors a test_new_angle card to the ad set it copies", () => {
    const out = guardRecommendations(
      [{ action_type: "test_new_angle", target_ref: "adset:1", why: "the angle needs its own read" }],
      twoSets(),
      "CAMP_1",
    );
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_2");
  });

  it("drops a test_new_angle that names no ad set to copy on a multi-ad-set campaign", () => {
    const out = guardRecommendations([{ action_type: "test_new_angle", target_ref: null, why: "x" }], twoSets(), "CAMP_1");
    expect(out).toHaveLength(0);
  });

  it("resolves an ad ref to its parent ad set", () => {
    const facts = twoSets();
    facts.ads = [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:1", impressions: 5000 }];
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "ad:0", why: "fatiguing" }],
      facts,
      "CAMP_1",
    );
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_2");
  });

  it("drops it only when there is genuinely nowhere to land a creative", () => {
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: null, why: "no ad sets exist" }],
      { status: "ok", campaign_state: "active", economics: {}, ad_sets: [], ads: [] },
      "CAMP_1",
    );
    expect(out).toHaveLength(0);
  });
});

describe("nameRefs — the owner reads names, never refs", () => {
  const adsets = [{ name: "Broad Advantage+ 18-65" }];
  const ads = [{ name: "UGC Unboxing" }];

  it("swaps an ad set or ad ref for its name, possessive included", () => {
    expect(nameRefs("Pausing it frees half of adset:0's spend for ad:0.", adsets, ads))
      .toBe("Pausing it frees half of Broad Advantage+ 18-65's spend for UGC Unboxing.");
  });

  it("drops a bracketed ref that only repeats the name before it", () => {
    expect(nameRefs("Pause UGC Unboxing (ad:0) now", adsets, ads)).toBe("Pause UGC Unboxing now");
  });

  it("leaves a ref with nothing behind it alone", () => {
    expect(nameRefs("see adset:4", adsets, ads)).toBe("see adset:4");
  });
});
