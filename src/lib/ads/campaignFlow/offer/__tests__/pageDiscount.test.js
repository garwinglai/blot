import { describe, it, expect } from "vitest";
import { findPageDiscount } from "../pageDiscount";

const page = (...texts) => ({ sections: { page: { site_copy: texts.map((text) => ({ text })) } } });

describe("findPageDiscount", () => {
  it("finds money off, as the sentence on the page says it", () => {
    expect(findPageDiscount(page("Welcome! Get 20% off your first order. Ships free."))).toBe("Get 20% off your first order");
    expect(findPageDiscount(page("## Deals\nUse code WELCOME10 at checkout"))).toBe("Use code WELCOME10 at checkout");
    expect(findPageDiscount(page("Take $15 off any plan today"))).toBe("Take $15 off any plan today");
  });

  // What they already offer is Blot's to use without asking, so it is not a find.
  it("does not count a free trial, a guarantee or free shipping", () => {
    expect(findPageDiscount(page("Start your 7-day free trial. 30-day money-back guarantee. Free shipping."))).toBeNull();
    expect(findPageDiscount(null)).toBeNull();
  });
});
