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

  it("stays silent when there's no homepage to fall back to (different error, not this one)", () => {
    expect(
      deriveClampNotes({
        planData: planNoLanding,
        businessUrl: null,
        usesWebsiteDestination: true,
      }),
    ).toHaveLength(0);
  });
});
