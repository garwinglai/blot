import { describe, it, expect } from "vitest";
import { buildMapConfirmText } from "../mapPromptText";

const needed = [{ name: "See Details | Challenge", count: 4 }, { name: "View More Challenge", count: 2 }];

describe("what the pixel card sends back", () => {
  // Live 2026-09-15: "none of them are real conversions" was read as the whole pixel, 94 standard Leads included.
  it("names the events it covered, so it never speaks for the whole pixel", () => {
    expect(buildMapConfirmText({ entries: { "See Details | Challenge": "NOT_A_CONVERSION", "View More Challenge": "NOT_A_CONVERSION" }, needed }))
      .toBe("I mapped the pixel events you asked about. See Details | Challenge, View More Challenge are just clicks or views, not a conversion.");
    expect(buildMapConfirmText({ entries: { "See Details | Challenge": "LEAD", "View More Challenge": "NOT_A_CONVERSION" }, needed }))
      .toBe("I mapped the pixel events you asked about: See Details | Challenge = Lead. View More Challenge is just a click or a view, not a conversion.");
    expect(buildMapConfirmText({ ignore: true, entries: {}, needed })).toBe("Skip the pixel event mapping for now.");
  });
});
