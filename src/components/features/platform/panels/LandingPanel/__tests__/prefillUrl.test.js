import { describe, it, expect } from "vitest";
import { nextPrefill } from "../prefillUrl";

/**
 * ⚠️ THE BUG THIS EXISTS FOR: SWITCHING PRODUCTS KEPT THE FIRST ONE'S PAGE. The guard was
 * `if (url.trim()) return` — anything in the box stops the prefill — which is right for something
 * the owner typed and wrong for the URL our own previous prefill put there. So the second product
 * silently never took, and Blot read the first product's page and reported on it with full
 * confidence. A wrong page analysed successfully is the worst failure this form has.
 */
describe("filling in the address when a product is picked", () => {
  const A = "https://shop.com/products/ellie-pad";
  const B = "https://shop.com/products/other-thing";

  it("fills an empty box", () => {
    expect(nextPrefill({ url: "", prefilled: "", productUrl: A })).toBe(A);
  });

  /** The case that was broken: our own prefill is not the owner's input. */
  it("replaces the address a previous product put there", () => {
    expect(nextPrefill({ url: A, prefilled: A, productUrl: B })).toBe(B);
  });

  /**
   * ⚠️ THE HALF THAT MUST NOT REGRESS. The page someone wants read is often not the product's
   * canonical URL — a dedicated landing page, a variant, a campaign-specific page — and replacing
   * what they typed would analyse the wrong page and look like it worked.
   */
  it("never touches an address the owner typed", () => {
    expect(nextPrefill({ url: "https://shop.com/lp/summer", prefilled: "", productUrl: A })).toBe(null);
  });

  /** Editing a prefilled URL makes it theirs, from the first character changed. */
  it("stops replacing once they have edited what we filled in", () => {
    expect(nextPrefill({ url: `${A}?variant=red`, prefilled: A, productUrl: B })).toBe(null);
  });

  it("leaves the box alone for a product with no address on file", () => {
    expect(nextPrefill({ url: "", prefilled: "", productUrl: null })).toBe(null);
    expect(nextPrefill({ url: A, prefilled: A, productUrl: undefined })).toBe(null);
  });

  /** Re-picking the same product is not a change; rewriting the box would just move the cursor. */
  it("does nothing when the address is already the right one", () => {
    expect(nextPrefill({ url: A, prefilled: A, productUrl: A })).toBe(null);
  });

  it("ignores surrounding whitespace on both sides of the comparison", () => {
    expect(nextPrefill({ url: `  ${A}  `, prefilled: A, productUrl: B })).toBe(B);
  });
});
