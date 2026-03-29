import { describe, it, expect } from "vitest";
import { resolveImages } from "../resolveImages";

describe("resolveImages", () => {
  it("returns product images filtered by asset_category", () => {
    const brandKit = {
      assets: [
        { id: "1", source_url: "https://img/p1.png", file_name: "p1.png", asset_category: "product" },
        { id: "2", source_url: "https://img/l1.png", file_name: "l1.png", asset_category: "lifestyle" },
        { id: "3", source_url: "https://img/p2.png", file_name: "p2.png", asset_category: "product" },
      ],
      logo_url: "https://img/logo.png",
    };
    const result = resolveImages(brandKit);
    expect(result.productImages).toHaveLength(2);
    expect(result.productImages[0].id).toBe("1");
    expect(result.productImages[1].id).toBe("3");
  });

  it("returns logo from brandKit.logo_url", () => {
    const brandKit = {
      assets: [],
      logo_url: "https://img/logo.png",
    };
    const result = resolveImages(brandKit);
    expect(result.logo).toBe("https://img/logo.png");
  });

  it("returns null logo when no logo_url", () => {
    const brandKit = { assets: [] };
    const result = resolveImages(brandKit);
    expect(result.logo).toBeNull();
  });

  it("returns empty arrays for null brandKit", () => {
    const result = resolveImages(null);
    expect(result.productImages).toEqual([]);
    expect(result.logo).toBeNull();
    expect(result.lifestyleImages).toEqual([]);
  });

  it("returns empty arrays for brandKit with no assets", () => {
    const result = resolveImages({ logo_url: null });
    expect(result.productImages).toEqual([]);
    expect(result.lifestyleImages).toEqual([]);
  });

  it("filters lifestyle images correctly", () => {
    const brandKit = {
      assets: [
        { id: "1", source_url: "https://img/l1.png", file_name: "l1.png", asset_category: "lifestyle" },
        { id: "2", source_url: "https://img/l2.png", file_name: "l2.png", asset_category: "lifestyle" },
        { id: "3", source_url: "https://img/p1.png", file_name: "p1.png", asset_category: "product" },
      ],
    };
    const result = resolveImages(brandKit);
    expect(result.lifestyleImages).toHaveLength(2);
    expect(result.lifestyleImages[0].id).toBe("1");
    expect(result.lifestyleImages[1].id).toBe("2");
  });

  it("maps product images to {id, url, name} format", () => {
    const brandKit = {
      assets: [
        { id: "42", source_url: "https://img/shoe.png", file_name: "shoe.png", asset_category: "product" },
      ],
    };
    const result = resolveImages(brandKit);
    expect(result.productImages[0]).toEqual({
      id: "42",
      url: "https://img/shoe.png",
      name: "shoe.png",
    });
  });

  it("ignores assets with unrecognized categories", () => {
    const brandKit = {
      assets: [
        { id: "1", source_url: "url", file_name: "f.png", asset_category: "banner" },
        { id: "2", source_url: "url", file_name: "f.png", asset_category: "product" },
      ],
    };
    const result = resolveImages(brandKit);
    expect(result.productImages).toHaveLength(1);
    expect(result.lifestyleImages).toHaveLength(0);
  });
});
