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

/**
 * ⚠️ CAUGHT LIVE ON THE FIRST RUN THAT PRODUCED ALTERNATES. This module named
 * its fields one at a time, so the wordings added on 2026-08-19 skipped it
 * entirely: "Start free — 3,000 credits, no credit card." shipped with an em
 * dash while the lead body directly above it was clean. Four fifths of the
 * impressions on that ad would have carried punctuation the whole product bans.
 */
describe("the other wordings get the same treatment as the lead", () => {
  it("strips banned punctuation from every alternate", () => {
    const ad = sanitizeGeneratedAd({
      primary_text: "A clean lead body.",
      primary_text_alternates: [
        "Start free — 3,000 credits, no credit card.",
        "Blot plans it; you approve it.",
      ],
      headline: "A clean headline",
      headline_alternates: ["An entire ad team — in one chat"],
    });
    expect(ad.primary_text_alternates[0]).not.toMatch(/—/);
    expect(ad.primary_text_alternates[1]).not.toMatch(/;/);
    expect(ad.headline_alternates[0]).not.toMatch(/—/);
  });

  it("leaves an ad that has no alternates alone", () => {
    const ad = sanitizeGeneratedAd({ primary_text: "Just the lead.", headline: "Just this" });
    expect(ad.primary_text_alternates).toBeUndefined();
  });
});
