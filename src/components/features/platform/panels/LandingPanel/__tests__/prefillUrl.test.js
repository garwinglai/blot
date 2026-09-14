import { describe, it, expect } from "vitest";
import { nextPrefill } from "../prefillUrl";

/**
 * Switching products must replace our own previous prefill, or Blot silently analyses the first
 * product's page.
 */
describe("filling in the address when a product is picked", () => {
  const A = "https://shop.com/products/ellie-pad";
  const B = "https://shop.com/products/other-thing";

  it("fills an empty box", () => {
    expect(nextPrefill({ url: "", prefilled: "", productUrl: A })).toBe(A);
  });

  /** Our own prefill is not the owner's input. */
  it("replaces the address a previous product put there", () => {
    expect(nextPrefill({ url: A, prefilled: A, productUrl: B })).toBe(B);
  });

  /**
   * ⚠️ A typed address is often not the product's canonical URL (a landing page, a variant), so
   * replacing it would analyse the wrong page and look like it worked.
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
