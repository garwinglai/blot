import { describe, it, expect } from "vitest";
import { describeMarkedArea, normalizeMarkBox } from "../describeMarkedArea";

describe("describeMarkedArea", () => {
  it("names the corner and the exact span", () => {
    expect(describeMarkedArea({ x0: 0.05, y0: 0.1, x1: 0.3, y1: 0.25 }))
      .toBe("the upper left of the picture (from 5% to 30% across and 10% to 25% down)");
  });

  it("says center for a mark in the middle", () => {
    expect(describeMarkedArea({ x0: 0.4, y0: 0.4, x1: 0.6, y1: 0.6 })).toMatch(/^the center of/);
  });

  it("reads lower middle and middle right without doubling words", () => {
    expect(describeMarkedArea({ x0: 0.4, y0: 0.8, x1: 0.6, y1: 0.95 })).toMatch(/^the lower middle/);
    expect(describeMarkedArea({ x0: 0.8, y0: 0.4, x1: 0.95, y1: 0.6 })).toMatch(/^the middle right/);
  });

  it("clamps a box that spills past the edge and fixes flipped corners", () => {
    expect(normalizeMarkBox({ x0: 1.2, y0: 0.5, x1: 0.8, y1: -0.1 })).toEqual({ x0: 0.8, y0: 0, x1: 1, y1: 0.5 });
  });

  it("returns null for junk, so nothing half-made reaches a prompt", () => {
    expect(describeMarkedArea(null)).toBeNull();
    expect(describeMarkedArea({ x0: "a", y0: 0, x1: 1, y1: 1 })).toBeNull();
    expect(describeMarkedArea({ x0: 0.5, y0: 0.5, x1: 0.5, y1: 0.9 })).toBeNull();
  });
});
