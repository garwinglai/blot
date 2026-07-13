import { describe, it, expect } from "vitest";
import { derivePrivacyUrlPlaceholder } from "../createAndPinLeadForm";

describe("derivePrivacyUrlPlaceholder", () => {
  it("returns the site origin from a bare host", () => {
    expect(derivePrivacyUrlPlaceholder("nomohaus.com")).toBe("https://nomohaus.com");
  });

  it("strips path/query to the origin (never a guessed subpath)", () => {
    expect(derivePrivacyUrlPlaceholder("https://shop.com/products/x?ref=ig")).toBe("https://shop.com");
  });

  it("preserves an explicit http scheme", () => {
    expect(derivePrivacyUrlPlaceholder("http://acme.io")).toBe("http://acme.io");
  });

  it("returns null for empty / non-string / unparseable input", () => {
    expect(derivePrivacyUrlPlaceholder(null)).toBeNull();
    expect(derivePrivacyUrlPlaceholder("")).toBeNull();
    expect(derivePrivacyUrlPlaceholder("   ")).toBeNull();
    expect(derivePrivacyUrlPlaceholder(42)).toBeNull();
  });
});
