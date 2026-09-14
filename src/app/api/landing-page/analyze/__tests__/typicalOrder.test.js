import { describe, it, expect } from "vitest";
import { typicalOrder } from "../route";

/**
 * The typical order figure carries its provenance. An unlabelled number loses to a general
 * conversion principle, so the model has to be told where the number came from.
 */
describe("what a customer actually spends, and where the number came from", () => {
  it("says when it was computed from their real orders", () => {
    const t = typicalOrder(9900, "shopify_basket");
    expect(t).toContain("$99.00");
    expect(t).toMatch(/real paid orders containing this product/i);
  });

  /**
   * A `user_manual` value is the owner's own figure, which syncProductBasketAovs never overwrites.
   * It is the highest-authority source and must not be described as measured.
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
