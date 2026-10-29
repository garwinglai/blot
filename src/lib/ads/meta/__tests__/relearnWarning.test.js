import { describe, it, expect } from "vitest";
import { relearnWarning, settleLine } from "../relearnWarning";

describe("relearnWarning", () => {
  // Owner, 2026-10-29: show the risk plainly and let them continue. Every effect listed.
  it("for a live ad edit, lists review, social proof, the whole ad set relearning, and what learning does", () => {
    const w = relearnWarning({ scope: "ad", adSetName: "Prospecting — US", adCount: 3, resultsPerWeek: 4 });
    expect(w.before).toEqual([
      "Meta reviews it again before the new version runs, usually within 24 hours.",
      "Its likes, comments and shares may disappear, so people seeing it lose that social proof.",
    ]);
    expect(w.learning).toBe('This restarts learning for the ad set "Prospecting — US", so it affects all 3 of its ads, not just this one.');
    expect(w.during).toEqual([
      "Cost per result usually goes up and swings from day to day.",
      "Delivery is less steady, so spend can come in uneven.",
      "It takes about 50 results to settle. At this ad set's pace of 4 results a week, that is about 13 weeks.",
      "Results from before today stop predicting what comes next. Blot judges the change only on results from today on.",
    ]);
  });

  it("an ad set change skips the ad-only effects", () => {
    expect(relearnWarning({ scope: "adset", adSetName: "Retargeting" }).before).toEqual([]);
  });

  // On a campaign budget a bid change can send several ad sets back at once (Meta's help).
  it("a campaign change says every ad set may relearn", () => {
    expect(relearnWarning({ scope: "campaign" }).learning).toBe("Every ad set in this campaign may restart learning.");
  });

  it("never uses an em dash or a semicolon of its own (UI copy rule)", () => {
    const w = relearnWarning({ scope: "ad", adCount: 2, resultsPerWeek: 0 });
    const text = [...w.before, w.learning, ...w.during].join(" ");
    expect(text).not.toMatch(/[—;]/);
  });
});

describe("settleLine", () => {
  it("says only the general rule until the pace is known", () => {
    expect(settleLine(null)).toBe("It takes about 50 results to settle.");
  });
  it("is honest when the ad set has no results to relearn from", () => {
    expect(settleLine(0)).toMatch(/no results in the last 7 days/);
  });
  it("reads a fast ad set as about a week", () => {
    expect(settleLine(80)).toMatch(/about a week\.$/);
  });
});
