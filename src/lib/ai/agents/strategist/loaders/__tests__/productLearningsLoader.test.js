import { describe, it, expect } from "vitest";
import { aggregateProductLearnings } from "../productLearningsLoader";

function makeLearning({ product_id, actual_cpa_cents, created_at = "2026-04-01T00:00:00Z" }) {
  return { product_id, actual_cpa_cents, created_at };
}

function makeContext(learnings) {
  return { meta: { past_winning_angles: learnings } };
}

describe("aggregateProductLearnings", () => {
  it("returns null when productId is missing", () => {
    expect(aggregateProductLearnings({ contextSnapshot: makeContext([]), productId: null })).toBeNull();
  });

  it("returns null when contextSnapshot has no past_winning_angles", () => {
    expect(aggregateProductLearnings({ contextSnapshot: {}, productId: "p1" })).toBeNull();
  });

  it("returns null when no learning matches the product", () => {
    const learnings = [makeLearning({ product_id: "p2", actual_cpa_cents: 1000 })];
    expect(aggregateProductLearnings({ contextSnapshot: makeContext(learnings), productId: "p1" })).toBeNull();
  });

  it("returns null when matching rows have actual_cpa_cents = 0", () => {
    const learnings = [
      makeLearning({ product_id: "p1", actual_cpa_cents: 0 }),
      makeLearning({ product_id: "p1", actual_cpa_cents: null }),
    ];
    expect(aggregateProductLearnings({ contextSnapshot: makeContext(learnings), productId: "p1" })).toBeNull();
  });

  it("aggregates a single matching campaign", () => {
    const learnings = [makeLearning({ product_id: "p1", actual_cpa_cents: 1500 })];
    const out = aggregateProductLearnings({ contextSnapshot: makeContext(learnings), productId: "p1" });
    expect(out).toEqual({
      campaign_count: 1,
      weighted_avg_cpa_cents: 1500,
      p25_cpa_cents: 1500,
      p75_cpa_cents: 1500,
      last_run_date: "2026-04-01T00:00:00Z",
    });
  });

  it("aggregates multiple matching campaigns with p25/p75 spread", () => {
    const learnings = [
      makeLearning({ product_id: "p1", actual_cpa_cents: 1000, created_at: "2026-03-01T00:00:00Z" }),
      makeLearning({ product_id: "p1", actual_cpa_cents: 2000, created_at: "2026-04-01T00:00:00Z" }),
      makeLearning({ product_id: "p1", actual_cpa_cents: 1500, created_at: "2026-02-01T00:00:00Z" }),
      makeLearning({ product_id: "p1", actual_cpa_cents: 2500, created_at: "2026-05-01T00:00:00Z" }),
    ];
    const out = aggregateProductLearnings({ contextSnapshot: makeContext(learnings), productId: "p1" });
    expect(out.campaign_count).toBe(4);
    expect(out.weighted_avg_cpa_cents).toBe(1750); // (1000+1500+2000+2500)/4
    expect(out.p25_cpa_cents).toBe(1500);
    expect(out.p75_cpa_cents).toBe(2500);
    expect(out.last_run_date).toBe("2026-05-01T00:00:00Z");
  });

  it("filters out learnings for other products", () => {
    const learnings = [
      makeLearning({ product_id: "p1", actual_cpa_cents: 1000 }),
      makeLearning({ product_id: "p2", actual_cpa_cents: 9999 }),
      makeLearning({ product_id: "p1", actual_cpa_cents: 1200 }),
    ];
    const out = aggregateProductLearnings({ contextSnapshot: makeContext(learnings), productId: "p1" });
    expect(out.campaign_count).toBe(2);
    expect(out.weighted_avg_cpa_cents).toBe(1100);
  });
});
