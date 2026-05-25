import { describe, it, expect } from "vitest";
import { pickTopReviews } from "../curation/pickTopReviews";

const now = new Date("2026-05-23").getTime();

function review(overrides = {}) {
  return {
    rating: 5,
    body: "Great product, exactly what I was looking for. Helps me get through long days at the office.",
    reviewer_name: "Alex",
    reviewer_verified: false,
    reviewed_at: "2026-05-01",
    ...overrides,
  };
}

describe("pickTopReviews", () => {
  it("returns [] for empty / non-array input", () => {
    expect(pickTopReviews(null)).toEqual([]);
    expect(pickTopReviews([])).toEqual([]);
  });

  it("filters out reviews with short or missing bodies", () => {
    const out = pickTopReviews([
      review({ body: "ok" }),
      review({ body: null }),
      review({ body: "This review has enough body text to be useful." }),
    ], { now });
    expect(out).toHaveLength(1);
  });

  it("ranks rating extremity higher than neutral ratings", () => {
    const out = pickTopReviews([
      review({ rating: 3, body: "It was fine. Decent value for the money. Nothing extraordinary.", reviewed_at: "2026-05-15" }),
      review({ rating: 5, body: "Absolutely loved it. Changed how I work each day. Best purchase this year.", reviewed_at: "2026-05-15" }),
    ], { now, maxN: 2 });
    expect(out[0].rating).toBe(5);
  });

  it("favors recent reviews over old ones at same rating + length", () => {
    const long = "Solid product that I keep coming back to. The build quality is what won me over.";
    const out = pickTopReviews([
      review({ rating: 5, body: long, reviewed_at: "2020-01-01" }),
      review({ rating: 5, body: long, reviewed_at: "2026-05-20" }),
    ], { now, maxN: 2 });
    expect(out[0].reviewed_at).toBe("2026-05-20");
  });

  it("returns at most maxN", () => {
    const reviews = Array.from({ length: 20 }, (_, i) => review({ body: `Review number ${i} with enough length to pass the filter.` }));
    expect(pickTopReviews(reviews, { now, maxN: 5 })).toHaveLength(5);
  });

  it("includes verified flag in output", () => {
    const out = pickTopReviews([review({ reviewer_verified: true })], { now });
    expect(out[0].verified).toBe(true);
  });
});
