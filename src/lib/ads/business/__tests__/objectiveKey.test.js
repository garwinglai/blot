import { describe, it, expect } from "vitest";
import { normalizeObjectiveKey } from "../objectiveKey";

describe("normalizeObjectiveKey", () => {
  it("maps Meta enums to keys", () => {
    expect(normalizeObjectiveKey("OUTCOME_SALES")).toBe("sales");
    expect(normalizeObjectiveKey("OUTCOME_LEADS")).toBe("leads");
    expect(normalizeObjectiveKey("OUTCOME_TRAFFIC")).toBe("traffic");
    expect(normalizeObjectiveKey("OUTCOME_AWARENESS")).toBe("awareness");
    expect(normalizeObjectiveKey("OUTCOME_ENGAGEMENT")).toBe("engagement");
    expect(normalizeObjectiveKey("OUTCOME_APP_PROMOTION")).toBe("app");
  });
  it("maps human labels to the same keys (so enum + label match)", () => {
    expect(normalizeObjectiveKey("Sales")).toBe("sales");
    expect(normalizeObjectiveKey("Conversions")).toBe("sales");
    expect(normalizeObjectiveKey("Lead Generation")).toBe("leads");
    expect(normalizeObjectiveKey("Brand Awareness")).toBe("awareness");
  });
  it("returns null for empty/unknown", () => {
    expect(normalizeObjectiveKey(null)).toBeNull();
    expect(normalizeObjectiveKey("")).toBeNull();
    expect(normalizeObjectiveKey("something else")).toBeNull();
    expect(normalizeObjectiveKey(123)).toBeNull();
  });
});
