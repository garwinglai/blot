import { describe, it, expect } from "vitest";
import { pickStyleReference } from "../pickStyleReference";

describe("pickStyleReference", () => {
  it("prefers a real brand photo asset (non-logo, non-product)", () => {
    const ctx = {
      assets: [
        { source_url: "https://x/logo.png", is_logo: true, asset_category: "logo" },
        { source_url: "https://x/lifestyle.jpg", is_logo: false, asset_category: "lifestyle" },
      ],
      brand: { visual: { homepage_screenshot_url: "https://x/home.png" } },
    };
    expect(pickStyleReference(ctx)).toBe("https://x/lifestyle.jpg");
  });

  it("skips logos and the product being advertised", () => {
    const ctx = {
      assets: [
        { source_url: "https://x/logo.png", is_logo: true, asset_category: "logo" },
        { source_url: "https://x/product.jpg", is_logo: false, asset_category: "product" },
      ],
      brand: { visual: { homepage_screenshot_url: "https://x/home.png" } },
    };
    // No usable brand photo → falls back to the homepage screenshot.
    expect(pickStyleReference(ctx)).toBe("https://x/home.png");
  });

  it("falls back to the homepage screenshot when no usable asset exists", () => {
    const ctx = {
      assets: [],
      brand: { visual: { homepage_screenshot_url: "https://x/home.png" } },
    };
    expect(pickStyleReference(ctx)).toBe("https://x/home.png");
  });

  it("ignores assets with no resolved url", () => {
    const ctx = {
      assets: [{ source_url: null, is_logo: false, asset_category: "lifestyle" }],
      brand: { visual: { homepage_screenshot_url: "https://x/home.png" } },
    };
    expect(pickStyleReference(ctx)).toBe("https://x/home.png");
  });

  it("returns null when the brand has no visual anchor at all", () => {
    expect(pickStyleReference({ assets: [], brand: { visual: {} } })).toBeNull();
    expect(pickStyleReference({})).toBeNull();
  });
});
