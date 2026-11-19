import { describe, it, expect } from "vitest";
import { splitSummary } from "../splitSummary";

describe("splitSummary", () => {
  it("leads with the first sentence and bullets the rest", () => {
    const s = splitSummary("Still dark: paused since August 26. The page now loads in 1.7s, so the blocker is gone. But the resume never went live at a $156 CPM.");
    expect(s.lead).toBe("Still dark: paused since August 26.");
    expect(s.points).toEqual(["The page now loads in 1.7s, so the blocker is gone.", "But the resume never went live at a $156 CPM."]);
  });
  it("keeps decimals and dollars whole", () => {
    expect(splitSummary("Each lead cost $345.47 at a 2.84% click rate.").points).toEqual([]);
  });
  it("handles a one-sentence or empty verdict", () => {
    expect(splitSummary("On track.")).toEqual({ lead: "On track.", points: [] });
    expect(splitSummary(null)).toEqual({ lead: "", points: [] });
  });
});
