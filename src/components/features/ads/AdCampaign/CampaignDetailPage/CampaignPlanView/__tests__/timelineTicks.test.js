import { describe, it, expect } from "vitest";
import { dayPosition, timelineTicks } from "../timelineTicks";

describe("timeline ticks", () => {
  it("puts day 1 on the left edge and the last day on the right", () => {
    expect(dayPosition(1, 14)).toBe(0);
    expect(dayPosition(14, 14)).toBe(100);
  });

  it("keeps every label on a 14 day flight, where none collide", () => {
    expect(timelineTicks(14, [1, 3, 7, 13, 14]).map((t) => t.day)).toEqual([1, 3, 7, 13, 14]);
  });

  // A dropped label still has its pin and its table row. A nudged one would sit
  // under a spot on the bar it does not name.
  it("drops a label that would overlap, and never drops the last day", () => {
    expect(timelineTicks(30, [2, 7, 14, 29]).map((t) => t.day)).toEqual([1, 7, 14, 30]);
  });

  it("returns nothing for a flight with no length", () => {
    expect(timelineTicks(null, [1])).toEqual([]);
  });
});
