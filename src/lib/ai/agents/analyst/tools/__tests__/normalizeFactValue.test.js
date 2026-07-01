import { describe, it, expect } from "vitest";
import { normalizeFactValue } from "../recordAnalysisOutcome";

describe("normalizeFactValue", () => {
  it("stores money passed as DOLLARS in cents (the $250 → $25k regression)", () => {
    expect(normalizeFactValue(250, "dollars")).toBe(25000); // $250, not 2,500,000
    expect(normalizeFactValue(99.5, "dollars")).toBe(9950);
    expect(normalizeFactValue(1000, "dollars")).toBe(100000);
  });

  it("normalizes a rate to a fraction whether given as percent or fraction", () => {
    expect(normalizeFactValue(30, "ratio")).toBe(0.3);
    expect(normalizeFactValue(0.3, "ratio")).toBe(0.3);
    expect(normalizeFactValue(15, "ratio")).toBe(0.15);
  });

  it("passes a plain number through", () => {
    expect(normalizeFactValue(5, "number")).toBe(5);
  });

  it("returns null for a non-numeric value", () => {
    expect(normalizeFactValue("abc", "dollars")).toBeNull();
  });
});
