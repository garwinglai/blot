import { describe, expect, it } from "vitest";
import { brandDisplayName } from "../brandName";

describe("brandDisplayName", () => {
  /**
   * ⚠️ THE MEASURED CASE. Run a00add42 printed "madgicx.com" as the company
   * name three times, including in the subline "madgicx.com · found by ...".
   */
  it("pulls the company out of a page named after its domain", () => {
    expect(brandDisplayName("madgicx.com")).toBe("Madgicx");
    expect(brandDisplayName("Madgicx.com")).toBe("Madgicx");
  });

  it("handles a multi-label public suffix", () => {
    expect(brandDisplayName("example.co.uk")).toBe("Example");
    expect(brandDisplayName("shop.example.co.uk")).toBe("Example");
    expect(brandDisplayName("brand.com.au")).toBe("Brand");
  });

  it("walks past a subdomain that carries no identity", () => {
    expect(brandDisplayName("www.jumptastic.com")).toBe("Jumptastic");
    expect(brandDisplayName("get.hedgehog.io")).toBe("Hedgehog");
    expect(brandDisplayName("shop.rockcastle.net")).toBe("Rockcastle");
  });

  it("keeps a domain that is only a noise label", () => {
    // "shop.com" is a company called Shop, not an empty string.
    expect(brandDisplayName("shop.com")).toBe("Shop");
  });

  it("reads hyphens as word breaks", () => {
    expect(brandDisplayName("bounce-house-atl.com")).toBe("Bounce House Atl");
    expect(brandDisplayName("house-of-flowers.com")).toBe("House of Flowers");
  });

  /**
   * ⚠️ THE FAILURE THAT MATTERS IS RENAMING A REAL COMPANY, so the test only
   * fires when the whole string is a hostname.
   */
  describe("leaves a real name alone", () => {
    for (const name of [
      "Mr. Paid Social",
      "Ben & Jerry's Inc.",
      "Bounce.co Party Rentals",
      "Rockcastle Florist",
      "AdCreative.ai — Official",
      "3.14 Pizza",
    ]) {
      it(name, () => expect(brandDisplayName(name)).toBe(name));
    }
  });

  it("survives nothing at all", () => {
    expect(brandDisplayName("")).toBe("");
    expect(brandDisplayName(null)).toBe("");
    expect(brandDisplayName(undefined)).toBe("");
  });

  it("never returns a bare number", () => {
    expect(brandDisplayName("123.com")).toBe("123.com");
  });
});
