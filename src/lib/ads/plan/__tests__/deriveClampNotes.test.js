import { describe, it, expect } from "vitest";
import { deriveClampNotes } from "../deriveClampNotes";

const planWithLanding = {
  product_focus: { name: "Ellie Pad", landing_url: "https://shop.example.com/ellie-pad" },
};
const planNoLanding = {
  product_focus: { name: "Ellie Pad", landing_url: null },
};

describe("deriveClampNotes — a campaign with no page to send people to", () => {
  /**
   * ⚠️ This function and checkPlanDestination both skip on the same missing link, so without this
   * note the owner gets a campaign that can't launch, with no warning from anywhere.
   */
  it("raises the missing link, which nothing else reports at build time", () => {
    const notes = deriveClampNotes({ planData: planNoLanding, usesWebsiteDestination: true });
    expect(notes).toHaveLength(1);
    expect(notes[0].key).toBe("landing_page_missing");
    expect(notes[0].severity).toBe("critical");
    expect(notes[0].detail).toMatch(/couldn't check the destination/i);
    expect(notes[0].detail).not.toMatch(/homepage|brand kit/i);
  });

  it("stays silent when the product has its own landing page", () => {
    expect(deriveClampNotes({ planData: planWithLanding, usesWebsiteDestination: true })).toHaveLength(0);
  });

  it("says nothing when Meta doesn't send the ads to a page (Instant Form, awareness, engagement)", () => {
    expect(deriveClampNotes({ planData: planNoLanding, usesWebsiteDestination: false })).toHaveLength(0);
  });
});
