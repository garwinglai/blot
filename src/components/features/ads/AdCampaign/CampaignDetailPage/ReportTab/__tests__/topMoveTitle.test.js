import { describe, it, expect } from "vitest";
import { topMoveTitle } from "../reportMoveData";

const move = (title, rank) => ({ priority_rank: rank, signal_data: { title } });
const fix = (title, rank) => ({ title, priority_rank: rank, kind: "manual_task" });

describe("topMoveTitle", () => {
  it("names the best-ranked card across moves and owner fixes", () => {
    const moves = { executable: [move("Build relaunch on the automation angle", 2)], ledger: [fix("Fix the page to capture leads", 1)], questions: [] };
    expect(topMoveTitle(moves)).toBe("Fix the page to capture leads");
  });
  it("puts a platform card first, as the board does", () => {
    const moves = { platform: [{ signal_data: { title: "Link your product" } }], executable: [move("Pause the refund ad", 1)], ledger: [] };
    expect(topMoveTitle(moves)).toBe("Link your product");
  });
  it("falls back to a question, and to nothing when no card has a title", () => {
    expect(topMoveTitle({ executable: [], ledger: [], questions: [{ title: "What share of trials become paid?" }] })).toBe("What share of trials become paid?");
    expect(topMoveTitle({ executable: [{ action_type: "pause_ad" }], ledger: [] })).toBe(null);
    expect(topMoveTitle(null)).toBe(null);
  });
});
