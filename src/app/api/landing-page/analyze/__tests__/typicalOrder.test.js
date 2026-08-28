import { describe, it, expect } from "vitest";
import { typicalOrder } from "../route";

/**
 * ⚠️ SEVEN RUNS LOST TO A BARE NUMBER. Every read of nomohaus.com opened with "default the buy box
 * to Buy 1 at $37", the last one arguing from general sticker-shock reasoning while a $99 typical
 * order sat unlabelled in the same context. A model weighing a well-known conversion principle
 * against an anonymous field will take the principle, and it is not wrong to — nothing said the
 * field was more than a preference.
 *
 * Six attempts before this one added prose telling the model how to read that number. This one says
 * where it came from, which is what the speed section has always done: a Lighthouse simulation and
 * 28 days of real Chrome visitors are both "a number of seconds" until you label them.
 */
describe("what a customer actually spends, and where the number came from", () => {
  it("says when it was computed from their real orders", () => {
    const t = typicalOrder(9900, "shopify_basket");
    expect(t).toContain("$99.00");
    expect(t).toMatch(/real paid orders containing this product/i);
  });

  /**
   * ⚠️ NOT A MEASUREMENT, AND NOT A GUESS EITHER. syncProductBasketAovs refuses to overwrite a
   * `user_manual` row, because the owner may know about bundles and pricing changes we cannot see —
   * so it is the highest-authority source this system has, and it must not be dressed up as the
   * other one. nomohaus.com's $99 is exactly this case.
   */
  it("says plainly when the owner typed it, without implying it was measured", () => {
    const t = typicalOrder(9900, "user_manual");
    expect(t).toContain("$99.00");
    expect(t).toMatch(/the owner entered themselves/i);
    expect(t).not.toMatch(/orders/i);
  });

  /** No provenance is its own answer: hand over the figure and claim nothing about it. */
  it("makes no claim when it does not know the source", () => {
    expect(typicalOrder(9900, null)).toBe("$99.00");
    expect(typicalOrder(9900, "something_new")).toBe("$99.00");
  });

  it("stays absent when there is no typical order on file", () => {
    expect(typicalOrder(null, "shopify_basket")).toBe(null);
    expect(typicalOrder(undefined, null)).toBe(null);
  });

  /** Cents in, dollars out, and a round number still gets its decimals. */
  it("formats whole dollars the way the rest of the record does", () => {
    expect(typicalOrder(10000, null)).toBe("$100.00");
    expect(typicalOrder(3750, null)).toBe("$37.50");
  });
});
