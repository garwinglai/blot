/**
 * The card speaks for every outcome, so the thing worth pinning is that it never claims more than
 * the check earned: a page Blot couldn't load must not offer to show the owner that page, and a
 * page that checked out must not be indistinguishable from one nobody opened.
 */
import { describe, it, expect } from "vitest";
import { presentCheck } from "../checkPresentation";

describe("presentCheck", () => {
  it("says nothing when there is no record (a lead-form campaign never had a page)", () => {
    expect(presentCheck(null)).toBeNull();
    expect(presentCheck({})).toBeNull();
    expect(presentCheck({ status: "clean" })).toBeNull(); // no url = nothing was opened
  });

  it("reports a clean page instead of staying silent about it", () => {
    const v = presentCheck({ url: "https://www.shop.com/serum", status: "clean", findings: [] });
    expect(v.tone).toBe("clean");
    expect(v.canOpen).toBe(true);
    expect(v.findings).toHaveLength(0);
    expect(v.note).toContain("shop.com"); // said as a person would, no www
  });

  it("leads with the findings when there are any, and flags a fatal one", () => {
    const v = presentCheck({
      url: "https://shop.com/serum",
      status: "issues",
      findings: [
        { severity: "critical", issue: "The page sells a different product", fix: "Point the ads at the serum page", section: 1 },
        { severity: "warn", issue: "No price above the fold", fix: "Move the price up", section: 1 },
      ],
    });
    expect(v.title).toBe("2 recommendations for your landing page");
    expect(v.note).toContain("stop this campaign working");
    expect(v.canOpen).toBe(true);
  });

  it("counts one finding in the singular", () => {
    const v = presentCheck({ url: "https://shop.com", status: "issues", findings: [{ severity: "warn", issue: "x", fix: "y" }] });
    expect(v.title).toBe("1 recommendation for your landing page");
    expect(v.note).not.toContain("stop this campaign working");
  });

  it("stays quiet when 'issues' was stamped with an empty list", () => {
    expect(presentCheck({ url: "https://shop.com", status: "issues", findings: [] })).toBeNull();
  });

  // The honest half. Blot can only show a page it managed to load.
  it.each(["unreachable", "empty", "not_a_web_page"])("offers no page viewer after a failed %s load", (status) => {
    const v = presentCheck({ url: "https://shop.com/serum", status, findings: [] });
    expect(v).not.toBeNull();
    expect(v.canOpen).toBe(false);
    expect(v.tone).toBe("unknown");
  });

  it("owns the miss when the page loaded but Blot's read of it failed", () => {
    const v = presentCheck({ url: "https://shop.com/serum", status: "unjudged", findings: [] });
    expect(v.canOpen).toBe(true); // the page IS available, only the verdict isn't
    expect(v.title).toContain("couldn't finish reading");
  });

  it("ignores a status it doesn't know rather than guessing at one", () => {
    expect(presentCheck({ url: "https://shop.com", status: "weird" })).toBeNull();
  });
});
