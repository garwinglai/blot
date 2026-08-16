import { describe, it, expect } from "vitest";
import { resolveReviewProof, canQuoteCustomer, reviewsFromAnchors } from "../resolveReviewProof";

const real = { body: "These held up through four washes and still look new.", reviewer_name: "Dana R.", rating: 5 };
const tooShort = { body: "Great!", reviewer_name: "Sam", rating: 5 };
const tooLong = { body: `I ${"really ".repeat(40)}liked it.`, reviewer_name: "Kim", rating: 5 };

describe("resolveReviewProof", () => {
  it("takes the first review with enough to say", () => {
    expect(resolveReviewProof({ reviews: [tooShort, real] })).toEqual({
      quote: "These held up through four washes and still look new.",
      attribution: "Dana R.",
      rating: 5,
    });
  });

  it("has nothing to offer when there are no reviews", () => {
    expect(resolveReviewProof({ reviews: [] })).toBeNull();
    expect(resolveReviewProof({})).toBeNull();
    expect(resolveReviewProof({ reviews: "not an array" })).toBeNull();
  });

  it("passes over a rating with no argument in it", () => {
    expect(resolveReviewProof({ reviews: [tooShort] })).toBeNull();
  });

  /**
   * ⚠️ NEVER TRUNCATED. A quote shortened to fit is no longer what the customer
   * said, which is the only property this format has. Too long means "not this
   * review", never "this review, trimmed".
   */
  it("skips a review too long to set rather than cutting it down", () => {
    expect(resolveReviewProof({ reviews: [tooLong] })).toBeNull();
    expect(resolveReviewProof({ reviews: [tooLong, real] }).quote).toBe(real.body);
  });

  it("survives junk in the list", () => {
    expect(resolveReviewProof({ reviews: [null, undefined, {}, { body: 7 }] })).toBeNull();
  });

  it("keeps an anonymous review usable", () => {
    const s = resolveReviewProof({ reviews: [{ body: real.body, rating: 4 }] });
    expect(s.attribution).toBeNull();
    expect(canQuoteCustomer(s)).toBe(true);
  });
});

describe("canQuoteCustomer", () => {
  /**
   * The gate this whole file exists for. A fabricated owner misrepresents the
   * advertiser; a fabricated review misrepresents a CUSTOMER and is a false
   * endorsement. Every source consulted names the testimonial static a top
   * format AND says specificity is what makes it work — which is exactly what a
   * model with no reviews in front of it will invent.
   */
  it("is false for everything that is not a real quote", () => {
    expect(canQuoteCustomer(null)).toBe(false);
    expect(canQuoteCustomer({})).toBe(false);
    expect(canQuoteCustomer({ quote: "nice" })).toBe(false);
    expect(canQuoteCustomer(resolveReviewProof({ reviews: [] }))).toBe(false);
  });
});

describe("reviewsFromAnchors", () => {
  it("finds the reviews anchor among the others", () => {
    const anchors = [
      { type: "brand_voice", examples: [] },
      { type: "reviews", authority: "high", reviews: [real] },
    ];
    expect(reviewsFromAnchors(anchors)).toEqual([real]);
  });

  it("returns nothing when the anchor is absent or malformed", () => {
    expect(reviewsFromAnchors([{ type: "brand_voice" }])).toEqual([]);
    expect(reviewsFromAnchors([{ type: "reviews" }])).toEqual([]);
    expect(reviewsFromAnchors(null)).toEqual([]);
  });
});
