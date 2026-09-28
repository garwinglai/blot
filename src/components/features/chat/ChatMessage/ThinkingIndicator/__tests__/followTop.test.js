import { describe, it, expect } from "vitest";
import { followTop } from "../useFollowNewest";

// A four-row window (116px) over ten 30px rows (300px tall).
const list = { clientHeight: 116, scrollHeight: 300 };

describe("followTop", () => {
  it("puts the working row on the bottom edge, not the not-started rows below it", () => {
    // Row 5 of 10 is working: its bottom is at 150px, so the window shows rows 2-5.
    expect(followTop({ ...list, rowBottom: 150 })).toBe(34);
  });

  it("goes to the bottom when nothing is working", () => {
    expect(followTop({ ...list, rowBottom: null })).toBe(184);
  });

  it("stays at the top while the working row is already in the first window", () => {
    expect(followTop({ ...list, rowBottom: 60 })).toBe(0);
  });

  it("never scrolls past the bottom for the last row", () => {
    expect(followTop({ ...list, rowBottom: 310 })).toBe(184);
  });

  it("stays at zero for a list shorter than its window", () => {
    expect(followTop({ clientHeight: 116, scrollHeight: 60, rowBottom: 60 })).toBe(0);
  });
});
