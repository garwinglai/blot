import { describe, it, expect } from "vitest";
import { sanitizeFilenameBase, sanitizeFilename } from "../filename";

// Supabase Storage rejects object keys containing characters outside a narrow
// safe set. Anything reaching a storage path from outside the app has to come
// through here, so these cases are the contract.
describe("sanitizeFilenameBase", () => {
  it("strips the pipe that broke saving a Meta ad headline", () => {
    expect(sanitizeFilenameBase("Download Now | NextPlate")).toBe("Download_Now_NextPlate");
  });

  it("strips emoji and punctuation", () => {
    expect(sanitizeFilenameBase("Rescue a Croissant 🥐!")).toBe("Rescue_a_Croissant");
    expect(sanitizeFilenameBase("50% off #deal")).toBe("50_off_deal");
  });

  it("keeps letters, digits and hyphens", () => {
    expect(sanitizeFilenameBase("spring-sale-2026")).toBe("spring-sale-2026");
  });

  it("collapses runs of separators and trims the edges", () => {
    expect(sanitizeFilenameBase("  ***a   b***  ")).toBe("a_b");
  });

  it("caps length without leaving a trailing separator", () => {
    const long = sanitizeFilenameBase("a".repeat(40) + " " + "b".repeat(40));
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith("_")).toBe(false);
  });

  it("never returns empty", () => {
    expect(sanitizeFilenameBase("🥐🥐🥐")).toBe("asset");
    expect(sanitizeFilenameBase("")).toBe("asset");
    expect(sanitizeFilenameBase(null)).toBe("asset");
    expect(sanitizeFilenameBase(undefined)).toBe("asset");
  });
});

describe("sanitizeFilename", () => {
  it("preserves and lowercases the extension", () => {
    expect(sanitizeFilename("My Photo.PNG")).toBe("My_Photo.png");
  });

  it("sanitizes the base but leaves the extension alone", () => {
    expect(sanitizeFilename("ad | creative.jpg")).toBe("ad_creative.jpg");
  });

  it("handles a name with no extension", () => {
    expect(sanitizeFilename("no extension here")).toBe("no_extension_here");
  });

  it("treats a leading dot as part of the name, not an extension", () => {
    expect(sanitizeFilename(".hidden")).toBe("hidden");
  });
});
