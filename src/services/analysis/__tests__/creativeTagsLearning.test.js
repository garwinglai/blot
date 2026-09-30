/**
 * ⚠️ OWNER CALL 2026-09-29 (META'S ANDROMEDA): what a campaign can teach is which KINDS of ad
 * won, read the same way every time: by picture, hook type and offer, pooled like angles,
 * with an ad Meta starved never counted as a loser.
 */
import { describe, it, expect } from "vitest";
import { evaluateTags, evaluateAdCohort } from "../evaluateAdWinners";
import { buildCreativeObservations } from "../buildCreativeObservations";
import { buildPriorKnowledge } from "../priorKnowledge";

const ad = (id, over) => ({ id, adsetId: "s1", conversions: 0, impressions: 0, ctr: 1, cpa_cents: 0, spend_cents: 0, ...over });
const tags = { a: { picture: "contrast", hook_type: "question", offer: "none" }, b: { picture: "before_after", hook_type: "question", offer: "free_trial" }, c: { picture: "contrast", hook_type: "number", offer: "none" } };
const tagsOf = (x) => tags[x.id] || null;

// Two contrast ads pool against one before/after, on a fair split with real conversions.
const ads = [
  ad("a", { conversions: 30, impressions: 10000, cpa_cents: 2000, spend_cents: 60000 }),
  ad("c", { conversions: 30, impressions: 10000, cpa_cents: 2000, spend_cents: 60000 }),
  ad("b", { conversions: 20, impressions: 9000, cpa_cents: 4000, spend_cents: 80000 }),
];

describe("evaluateTags", () => {
  it("pools the set once per tag, and skips a tag every ad shares", () => {
    const read = evaluateTags(ads, {}, tagsOf);
    expect(read.picture.winners[0].id).toBe("contrast");
    expect(read.picture.winners[0].ad_ids).toEqual(["a", "c"]);
    expect(read.offer.winners[0].id).toBe("none");
    expect(read.hook_type.winners[0].id).toBe("number");
  });

  it("reads nothing when an ad is untagged, rather than half a read", () => {
    expect(evaluateTags([...ads, ad("d", { impressions: 100 })], {}, tagsOf)?.picture).toBeUndefined();
    expect(evaluateTags(ads, {}, null)).toBeNull();
  });
});

describe("what the observation records", () => {
  const genome = new Map(Object.entries(tags).map(([id, t]) => [id, { angle: "pain", tags: t }]));
  const cohort = evaluateAdCohort(ads, { angleOf: () => "pain", tagsOf, completed: true });
  const { observations } = buildCreativeObservations(cohort, genome);

  it("carries the tag reads beside the angle read", () => {
    expect(observations[0].tags.picture.winner.value).toBe("contrast");
  });

  it("says which of four outcomes each ad had", () => {
    expect(observations[0].winner.outcome).toBe("won");
    expect(observations[0].losers.every((l) => l.outcome === "lost")).toBe(true);
  });

  it("calls an ad Meta passed over starved, not lost", () => {
    const lopsided = [
      ad("a", { conversions: 40, impressions: 30000, cpa_cents: 1500, spend_cents: 60000 }),
      ad("b", { conversions: 1, impressions: 1000, cpa_cents: 9000, spend_cents: 9000 }),
    ];
    const read = buildCreativeObservations(evaluateAdCohort(lopsided, { completed: true }), new Map()).observations[0];
    expect(read.losers[0].outcome).toBe("starved");
  });

  it("calls nothing converted too early", () => {
    const quiet = [ad("a", { impressions: 5000 }), ad("b", { impressions: 4000 })];
    const read = buildCreativeObservations(evaluateAdCohort(quiet, {}), new Map()).observations[0];
    expect(read.unread.map((u) => u.outcome)).toEqual(["too_early", "too_early"]);
  });
});

describe("what the next campaign reads", () => {
  it("adds up which kinds of ad won across campaigns", () => {
    const obs = (value, confidence = "moderate") => ({
      confidence, meta_allocated: false,
      winner: { genome: { angle: "pain" } }, losers: [],
      tags: { picture: { confidence, meta_allocated: false, winner: { value }, losers: [{ value: "product_hero" }] } },
    });
    const rows = [
      { product_id: "p1", objective: "SALES", creative_insights: { observations: [obs("contrast")] } },
      { product_id: "p1", objective: "SALES", creative_insights: { observations: [obs("contrast")] } },
    ];
    const prior = buildPriorKnowledge(rows, { productId: "p1" });
    expect(prior.creative.tags.picture.proven[0]).toEqual({ value: "contrast", won_campaigns: 2, confidence: "high" });
    expect(prior.creative.tags.picture.weak[0]).toEqual({ value: "product_hero", lost_campaigns: 2 });
  });
});
