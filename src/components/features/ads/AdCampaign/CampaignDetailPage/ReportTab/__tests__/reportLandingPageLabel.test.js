/**
 * What the report's page section promises is behind its button.
 *
 * ⚠️ THE LABEL HAS TO NAME SOMETHING THE OWNER CANNOT ALREADY SEE. Once the section spells the
 * findings out, "View page analysis" sitting under that list reads as "the same list again" — and
 * nobody clicks that, which strands the half of the read that genuinely needs the panel (each
 * finding located on a screenshot of their own page, the speed measurement, what is working).
 */
import { describe, it, expect } from "vitest";
import { __test__ } from "../ReportLandingPage";

const { buttonLabel } = __test__;

describe("buttonLabel", () => {
  it("leads with the findings the report had to cut", () => {
    expect(buttonLabel({ finding_count: 9, working_count: 5 }, 3)).toBe(
      "See 3 more, where each one is on the page, 5 already working",
    );
  });

  it("offers the locations when nothing was cut", () => {
    expect(buttonLabel({ finding_count: 4, working_count: 5 }, 0)).toBe(
      "See where each one is on the page, 5 already working",
    );
  });

  // A clean page still has a read worth opening — the screenshots and the speed measurement are
  // there, and "nothing to fix" is more convincing when you can see what was looked at.
  it("still says something when the page came back clean", () => {
    expect(buttonLabel({ finding_count: 0, working_count: 4 }, 0)).toBe("See 4 already working");
    expect(buttonLabel({ finding_count: 0, working_count: 0 }, 0)).toBe("Open the full page analysis");
  });

  it("never renders a naked count from a missing field", () => {
    expect(buttonLabel({}, 0)).toBe("Open the full page analysis");
  });
});
