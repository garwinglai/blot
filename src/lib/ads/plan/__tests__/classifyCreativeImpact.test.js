import { describe, it, expect } from "vitest";
import { classifyCreativeImpact } from "../classifyCreativeImpact";

describe("classifyCreativeImpact — content-invalidating edits prompt regen", () => {
  for (const field of ["objective", "offer", "discount", "product", "product_focus", "conversion_location", "destination"]) {
    it(`${field} → content, prompts`, () => {
      const v = classifyCreativeImpact({ field });
      expect(v.impact).toBe("content");
      expect(v.prompt).toBe(true);
      expect(v.reason).toBeTruthy();
    });
  }
});

describe("classifyCreativeImpact — no-impact edits apply silently", () => {
  for (const field of ["audience", "targeting", "placements", "bid_strategy", "bid_amount", "budget_control", "schedule", "landing_url", "name", "region"]) {
    it(`${field} → none, no prompt`, () => {
      const v = classifyCreativeImpact({ field });
      expect(v.impact).toBe("none");
      expect(v.prompt).toBe(false);
    });
  }
});

describe("classifyCreativeImpact — count deltas", () => {
  it("adding ads → count_delta with positive delta", () => {
    const v = classifyCreativeImpact({ field: "ad_count", from: 3, to: 5 });
    expect(v.impact).toBe("count_delta");
    expect(v.delta).toBe(2);
    expect(v.prompt).toBe(true);
    expect(v.reason).toMatch(/adding 2 ads/i);
  });
  it("removing ads → count_delta with negative delta", () => {
    const v = classifyCreativeImpact({ field: "ad_count", from: 5, to: 4 });
    expect(v.delta).toBe(-1);
    expect(v.reason).toMatch(/removing 1 ad\b/i);
  });
  it("no actual count change → none", () => {
    expect(classifyCreativeImpact({ field: "ad_count", from: 4, to: 4 }).impact).toBe("none");
  });
});

describe("classifyCreativeImpact — budget only matters when it moves the ad count", () => {
  it("budget change that keeps the count → none", () => {
    expect(classifyCreativeImpact({ field: "budget", recommendedCountFrom: 4, recommendedCountTo: 4 }).impact).toBe("none");
    expect(classifyCreativeImpact({ field: "budget" }).impact).toBe("none");
  });
  it("budget change that raises the count → count_delta", () => {
    const v = classifyCreativeImpact({ field: "budget", recommendedCountFrom: 4, recommendedCountTo: 6 });
    expect(v.impact).toBe("count_delta");
    expect(v.delta).toBe(2);
  });
});

describe("classifyCreativeImpact — unknown fields are safe (ask, don't silently skip)", () => {
  it("unknown field → content + prompt", () => {
    const v = classifyCreativeImpact({ field: "some_new_thing" });
    expect(v.impact).toBe("content");
    expect(v.prompt).toBe(true);
  });
  it("empty edit → content + prompt (never silently keep)", () => {
    expect(classifyCreativeImpact({}).prompt).toBe(true);
  });
});
