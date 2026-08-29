import { describe, it, expect } from "vitest";
import { deriveClampNotes } from "../deriveClampNotes";

// A plan whose focus product carries a real landing URL (no fallback needed).
const planWithLanding = {
  product_focus: { name: "Ellie Pad", landing_url: "https://shop.example.com/ellie-pad" },
};
// A plan with no product landing URL — push will fall back to the homepage.
const planNoLanding = {
  product_focus: { name: "Ellie Pad", landing_url: null },
};

describe("deriveClampNotes — landing-page homepage fallback", () => {
  it("flags the homepage fallback when a website campaign has no product page", () => {
    const notes = deriveClampNotes({
      planData: planNoLanding,
      businessUrl: "https://nomohaus.com",
      usesWebsiteDestination: true,
    });
    expect(notes).toHaveLength(1);
    expect(notes[0].key).toBe("landing_page_homepage_fallback");
    expect(notes[0].severity).toBe("warn");
    // The homepage it will fall back to is named in the detail so it's actionable.
    expect(notes[0].detail).toContain("https://nomohaus.com");
  });

  it("stays silent when the product has its own landing page", () => {
    expect(
      deriveClampNotes({
        planData: planWithLanding,
        businessUrl: "https://nomohaus.com",
        usesWebsiteDestination: true,
      }),
    ).toHaveLength(0);
  });

  it("stays silent for native lead forms — they never use a landing page", () => {
    expect(
      deriveClampNotes({
        planData: planNoLanding,
        businessUrl: "https://nomohaus.com",
        usesWebsiteDestination: false,
      }),
    ).toHaveLength(0);
  });

  /**
   * ⚠️ THIS USED TO ASSERT SILENCE, ON THE GROUNDS THAT A DIFFERENT ERROR COVERED IT. No error did.
   * A plan with no product page AND no homepage fell through both branches here saying nothing, and
   * checkPlanDestination skipped on the identical missing value saying nothing — so the owner got a
   * campaign whose ads link to an empty string, with no warning from anywhere. Live on nomohaus.com
   * 2026-08-29 that is exactly what shipped, and the only visible symptom was a landing-page
   * analysis that never appeared.
   */
  it("raises the ads having NO destination at all, which nothing else was reporting", () => {
    const notes = deriveClampNotes({
      planData: planNoLanding,
      businessUrl: null,
      usesWebsiteDestination: true,
    });
    expect(notes).toHaveLength(1);
    expect(notes[0].key).toBe("landing_page_missing");
    expect(notes[0].severity).toBe("critical");
    // Says why the page was never checked, so a missing analysis reads as a consequence rather
    // than as the feature being broken.
    expect(notes[0].detail).toMatch(/couldn't check the destination/i);
  });

  it("still says nothing for a lead form, which has no page either way", () => {
    expect(
      deriveClampNotes({ planData: planNoLanding, businessUrl: null, usesWebsiteDestination: false }),
    ).toHaveLength(0);
  });

  // The two notes are mutually exclusive: a homepage to fall back to is the fallback warning, no
  // homepage at all is the missing-destination one. Both firing would contradict each other.
  it("never raises both destination notes at once", () => {
    for (const businessUrl of [null, "https://nomohaus.com"]) {
      const keys = deriveClampNotes({ planData: planNoLanding, businessUrl, usesWebsiteDestination: true })
        .map((n) => n.key);
      expect(keys).toHaveLength(1);
    }
  });
});
