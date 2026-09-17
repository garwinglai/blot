import { describe, it, expect } from "vitest";
import { columnCountFor, dealIntoColumns } from "../masonryColumns";

describe("columnCountFor", () => {
  it("steps up at 300, 440 and 600, and stops at four", () => {
    expect(columnCountFor(299)).toBe(1);
    expect(columnCountFor(300)).toBe(2);
    expect(columnCountFor(440)).toBe(3);
    expect(columnCountFor(600)).toBe(4);
    expect(columnCountFor(2000)).toBe(4);
  });
});

describe("dealIntoColumns", () => {
  it("puts the newest row across the top, left to right", () => {
    const columns = dealIntoColumns([1, 2, 3, 4, 5, 6, 7], 3);
    expect(columns).toEqual([[1, 4, 7], [2, 5], [3, 6]]);
    expect(columns.map((c) => c[0])).toEqual([1, 2, 3]);
  });

  it("never returns zero columns", () => {
    expect(dealIntoColumns([1, 2], 0)).toEqual([[1, 2]]);
  });
});
