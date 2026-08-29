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

  it("keeps refresh_creative on the ad it named when the parent ad set can't be matched", () => {
    // ⚠️ THIS TEST USED TO ASSERT A DROP, AND THE DROP WAS THE BUG. An ad whose parent
    // cannot be matched, on a multi-ad-set campaign, left the creative recommendation with
    // nowhere to land — and it was deleted silently, so the owner saw nothing and Blot
    // looked like it had never suggested creative at all. The move is sound; only the ad set
    // is unknown, and that is a question the chat can ask. It survives, flagged.
    const facts = baseFacts({
      ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
      ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:9", impressions: 5000 }], // parent missing + 2 ad sets
    });
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "ad:0", why: "..." }],
      facts,
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    // Anchored to the ad Blot was reacting to — that is the informative half and it is not
    // in doubt. Only the landing ad set is unknown, and that is what the flag says.
    expect(out[0].entityType).toBe("ad");
    expect(out[0].entityId).toBe("AD_1");
    expect(out[0].signalData.needs_adset_choice).toBe(true);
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

  it("drops the WHOLE group when one member is filtered out", () => {
    // The kill fails the conversion floor and is not a proven dud, so it drops. The budget
    // raise would sail through on its own — and would then argue, in its own `why`, for
    // pooling two ad sets that are both still running. That card must not ship alone.
    const facts = twoAdSets();
    facts.ad_sets[1] = { ref: "adset:1", id: "AS_CUT", isLearning: false, conversions: 1, spend: 500 };
    const out = guardRecommendations(pair(), facts, "CAMP_1");
    expect(out).toHaveLength(0);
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
    facts.ad_sets[1] = { ref: "adset:1", id: "AS_CUT", isLearning: false, conversions: 1, spend: 500 };
    const out = guardRecommendations(
      [...pair(),
        { action_type: "kill_ad", target_ref: "ad:0", why: "loser", group_id: "other", priority_rank: 3 },
        { action_type: "reduce_budget", target_ref: null, why: "trim", group_id: "other", priority_rank: 4 }],
      { ...facts, ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:0", impressions: 9000, conversions: 15, spend: 40000 }] },
      "CAMP_1",
    );
    expect(out.map((a) => a.signalData.group_id).sort()).toEqual(["other", "other"]);
  });
});

describe("guardRecommendations — an ambiguous creative-add survives instead of vanishing", () => {
  const twoSets = () => ({
    status: "ok", campaign_state: "active", economics: {},
    ad_sets: [{ ref: "adset:0", id: "AS_1" }, { ref: "adset:1", id: "AS_2" }],
    ads: [],
  });

  it("keeps a campaign-level refresh_creative and flags the ad set as unresolved", () => {
    // Observed live 2026-08-29: this exact shape was dropped in silence, so Blot's creative
    // recommendation never reached the owner and looked like it was never made.
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: null, why: "nothing fresh is in test" }],
      twoSets(),
      "CAMP_1",
    );
    expect(out).toHaveLength(1);
    expect(out[0].entityType).toBe("campaign");
    expect(out[0].entityId).toBe("CAMP_1");
    expect(out[0].signalData.needs_adset_choice).toBe(true);
  });

  it("still resolves to the ad set when it can, and sets no flag", () => {
    const facts = twoSets();
    facts.ads = [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:1", impressions: 5000 }];
    const out = guardRecommendations(
      [{ action_type: "refresh_creative", target_ref: "ad:0", why: "fatiguing" }],
      facts,
      "CAMP_1",
    );
    expect(out[0].entityType).toBe("adset");
    expect(out[0].entityId).toBe("AS_2");
    expect(out[0].signalData.needs_adset_choice).toBeUndefined();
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
