import { describe, it, expect } from "vitest";
import { liveEditNote } from "../relearnWarning";

/**
 * One short note per kind of live change (owner call 2026-10-29), every claim Meta's own
 * ("Significant edits and learning phase").
 */
describe("liveEditNote", () => {
  it("an ad edit: new version, back to review, the ad set relearns, likes may not show", () => {
    expect(liveEditNote("ad")).toEqual({
      text: "Meta saves this as a new version of the same ad. It goes back to review, and the ad set starts learning again, so cost per result is usually higher and less steady for a while. Likes and comments from before may not show.",
      note: "If this ad hasn't run yet, none of this applies.",
    });
  });

  it("an ad set change: it relearns", () => {
    expect(liveEditNote("adset").text).toBe("The ad set starts learning again, so cost per result is usually higher and less steady for a while.");
    expect(liveEditNote("adset").note).toBe("If this ad set hasn't run yet, none of this applies.");
  });

  // On a campaign budget a bid change can send several ad sets back at once.
  it("a campaign bid change: every ad set may relearn", () => {
    expect(liveEditNote("campaign").text).toMatch(/^Every ad set in this campaign may start learning again/);
  });

  // Meta gives an example, not a threshold. The "about 20%" this used to print was not Meta's.
  it("a budget change says Meta's own example and never claims a percentage", () => {
    const { text } = liveEditNote("budget");
    expect(text).toContain("$100 to $101 a day is not likely to restart learning, but $100 to $1,000 may");
    expect(text).not.toMatch(/%/);
  });

  it("falls back to the ad set note for anything unnamed", () => {
    expect(liveEditNote("something")).toEqual(liveEditNote("adset"));
  });

  it("never uses an em dash or a semicolon (UI copy rule)", () => {
    for (const scope of ["ad", "adset", "campaign", "budget"]) {
      const { text, note } = liveEditNote(scope);
      expect(`${text} ${note}`).not.toMatch(/[—;]/);
    }
  });
});
