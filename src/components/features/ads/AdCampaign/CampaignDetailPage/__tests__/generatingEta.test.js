import { describe, it, expect } from "vitest";
import { expectedMinutes, formatElapsed, etaLine, adsInBuild } from "../generatingEta";

describe("the build's usual time", () => {
  it("grows with rounds of three ads, not with each ad", () => {
    expect(expectedMinutes(2)).toEqual({ low: 2, high: 4 });
    expect(expectedMinutes(3)).toEqual({ low: 2, high: 4 });
    expect(expectedMinutes(6)).toEqual({ low: 3, high: 5 });
    expect(expectedMinutes(8)).toEqual({ low: 4, high: 6 });
  });

  it("promises nothing before the plan says how many ads", () => {
    expect(expectedMinutes(0)).toBeNull();
    expect(etaLine(0, 30)).toBeNull();
  });

  it("stops promising once the build runs past the top of the range", () => {
    expect(etaLine(2, 239)).toBe("Usually 2 to 4 min");
    expect(etaLine(2, 241)).toBe("Taking longer than usual");
  });

  it("reads like a clock", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(3725)).toBe("1:02:05");
    expect(formatElapsed(-4)).toBe("0:00");
  });
});

// Dogfood 2026-10-30: 2 ads built into an 8-ad draft said "Usually 5 to 7 min", the range for 10.
describe("the range is for the ads this build makes", () => {
  it("reads what the build owes when it started, not the draft's total", () => {
    expect(adsInBuild({ total: 10, completed: 8 }, { done: 8, total: 10 })).toBe(2);
    expect(adsInBuild({ total: 2, completed: 0 }, { done: 8, total: 10 })).toBe(2);
    expect(etaLine(adsInBuild({ total: 10, completed: 8 }), 0)).toBe("Usually 2 to 4 min");
  });

  it("falls back to what is not done yet when the build left no record", () => {
    expect(adsInBuild(null, { done: 8, total: 10 })).toBe(2);
  });
});
