import { describe, it, expect } from "vitest";
import { computeLearningTimeline } from "../budgetMath";

describe("computeLearningTimeline", () => {
  it("returns unknown when inputs are missing", () => {
    expect(computeLearningTimeline({}).status).toBe("unknown");
    expect(computeLearningTimeline({ ad_count: 5 }).status).toBe("unknown");
    expect(computeLearningTimeline({ ad_count: 5, daily_budget_cents: 5000 }).status).toBe("unknown");
  });

  it("flags 'supports' when budget covers learning within 14 days per ad", () => {
    // $200/day, 2 ads = $100/ad/day. $20 CPA = 5 conv/ad/day. 50/5 = 10 days.
    const r = computeLearningTimeline({ ad_count: 2, daily_budget_cents: 20000, target_cpa_cents: 2000 });
    expect(r.status).toBe("supports");
    expect(r.days_per_ad).toBe(10);
  });

  it("flags 'slow' when learning takes 15-30 days per ad", () => {
    // $50/day, 5 ads = $10/ad/day. $20 CPA = 0.5 conv/ad/day. 50/0.5 = 100 days. Too slow.
    // Try: $200/day, 5 ads = $40/ad/day. $20 CPA = 2 conv/ad/day. 50/2 = 25 days. Slow.
    const r = computeLearningTimeline({ ad_count: 5, daily_budget_cents: 20000, target_cpa_cents: 2000 });
    expect(r.status).toBe("slow");
    expect(r.days_per_ad).toBeGreaterThan(14);
    expect(r.days_per_ad).toBeLessThanOrEqual(30);
  });

  it("flags 'too_slow' and recommends a smaller ad count when budget is insufficient", () => {
    // $50/day, 10 ads = $5/ad/day. $20 CPA = 0.25 conv/ad/day. 50/0.25 = 200 days.
    const r = computeLearningTimeline({ ad_count: 10, daily_budget_cents: 5000, target_cpa_cents: 2000 });
    expect(r.status).toBe("too_slow");
    expect(r.max_ads_for_30d).toBeLessThan(10);
    expect(r.max_ads_for_30d).toBeGreaterThanOrEqual(1);
    expect(r.message).toMatch(/reducing|raising/);
  });

  it("max_ads_for_30d never returns 0 (floor of 1)", () => {
    const r = computeLearningTimeline({ ad_count: 1, daily_budget_cents: 100, target_cpa_cents: 100000 });
    expect(r.max_ads_for_30d).toBeGreaterThanOrEqual(1);
  });
});
