/**
 * A software business's product shot is a screenshot, and every gate on the way to
 * the ad path used to test for the literal string "product".
 *
 * The failure this locks down was silent and total: a SaaS whose only real asset was
 * a picture of its own interface reported "no product images", so the shot menu was
 * built for a business with nothing to photograph and every interface in every ad
 * was invented by the image model. Measured 2026-09-09, the "screenshot" asset
 * category had been written zero times across the whole database.
 */

import { describe, it, expect } from "vitest";
import {
  PRODUCT_ASSET_CATEGORIES,
  isProductAsset,
  countProductAssets,
} from "../productAssets";
import { formatBrandContext } from "../formatBrandContext";

describe("what counts as a picture of the thing being sold", () => {
  it("counts a screenshot, which is the whole point of the file", () => {
    expect(isProductAsset({ asset_category: "screenshot" })).toBe(true);
  });

  it("still counts a physical product shot", () => {
    expect(isProductAsset({ asset_category: "product" })).toBe(true);
  });

  it("does not count a lifestyle scene as the isolated subject", () => {
    // A product in a room is usable in an ad but is not something an identity
    // lock can be built from, and treating it as one pins the lock to the furniture.
    expect(isProductAsset({ asset_category: "lifestyle" })).toBe(false);
  });

  it("does not count a logo or an uncategorised asset", () => {
    expect(isProductAsset({ asset_category: "logo" })).toBe(false);
    expect(isProductAsset({})).toBe(false);
    expect(isProductAsset(null)).toBe(false);
  });

  it("counts across a mixed library", () => {
    expect(
      countProductAssets([
        { asset_category: "screenshot" },
        { asset_category: "logo" },
        { asset_category: "product" },
        { asset_category: "lifestyle" },
      ]),
    ).toBe(2);
  });

  it("keeps the category list to the two that mean the subject itself", () => {
    // Widening this silently is how "Product images: 12 available" starts meaning
    // twelve banner crops.
    expect([...PRODUCT_ASSET_CATEGORIES].sort()).toEqual(["product", "screenshot"]);
  });
});

describe("the brand context the flag and the count both feed", () => {
  const kitWith = (assets) => ({
    business_name: "Testco",
    has_product_images: true,
    assets,
  });

  it("reports a real number for a software business, not zero", () => {
    // ⚠️ THE EXACT BUG: the flag accepted a screenshot while the count next to it
    // filtered on "product", so the context read "Product images: 0 available"
    // directly under a line telling Blot to build product-centric creative.
    const text = formatBrandContext(
      kitWith([{ asset_category: "screenshot" }, { asset_category: "screenshot" }]),
    );
    expect(text).toContain("Product images: 2 available");
    expect(text).not.toContain("Product images: 0 available");
  });

  it("is unchanged for a physical brand", () => {
    const text = formatBrandContext(kitWith([{ asset_category: "product" }]));
    expect(text).toContain("Product images: 1 available");
  });
});
