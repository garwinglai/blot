import { describe, it, expect } from "vitest";
import { sanitizeGeneratedAd } from "../sanitizeCopy";

// The actual transform (stripBannedFromText) is unit-tested in
// voicePrimitives.test.js. These tests cover the ad-shape mapping: that
// sanitizeGeneratedAd routes every copy field through the canonical and
// leaves non-prose fields (cta, source, slot names) alone.
describe("sanitizeGeneratedAd", () => {
  it("strips banned punctuation from primary_text, headline, description, and breakdown slots", () => {
    const ad = {
      primary_text: "Does both — no compromise; ever.",
      headline: "Leak-proof — and nice to look at",
      description: "styled — not hidden",
      cta: "SHOP_NOW",
      primary_text_breakdown: [
        { slot: "HOOK", text: "Most pads work — not look good.", source: null },
        { slot: "PROOF", text: "leak-proof core; machine-washable", source: "product:features" },
      ],
    };
    sanitizeGeneratedAd(ad);
    expect(ad.primary_text).toBe("Does both. No compromise. Ever.");
    expect(ad.headline).toBe("Leak-proof. And nice to look at");
    expect(ad.description).toBe("styled. Not hidden");
    expect(ad.cta).toBe("SHOP_NOW"); // enum left alone
    expect(ad.primary_text_breakdown[0].text).toBe("Most pads work. Not look good.");
    expect(ad.primary_text_breakdown[1].text).toBe("leak-proof core. Machine-washable");
    expect(ad.primary_text_breakdown[1].source).toBe("product:features"); // source untouched
  });

  it("leaves clean copy unchanged", () => {
    const ad = {
      primary_text: "You hide the pee pad before guests arrive. Free returns.",
      headline: "A pad that doesn't need hiding",
      cta: "LEARN_MORE",
    };
    sanitizeGeneratedAd(ad);
    expect(ad.primary_text).toBe("You hide the pee pad before guests arrive. Free returns.");
    expect(ad.headline).toBe("A pad that doesn't need hiding");
  });

  it("tolerates a missing breakdown and non-objects", () => {
    const ad = { primary_text: "clean copy", headline: "clean", cta: "LEARN_MORE" };
    expect(() => sanitizeGeneratedAd(ad)).not.toThrow();
    expect(sanitizeGeneratedAd(null)).toBe(null);
    expect(sanitizeGeneratedAd(undefined)).toBe(undefined);
  });
});
