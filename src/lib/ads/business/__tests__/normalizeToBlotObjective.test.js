import { describe, it, expect } from "vitest";
import { normalizeToBlotObjective } from "../objectiveMapping";

describe("normalizeToBlotObjective", () => {
  it("passes Blot short forms through", () => {
    for (const o of ["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]) {
      expect(normalizeToBlotObjective(o)).toBe(o);
    }
    expect(normalizeToBlotObjective("sales")).toBe("SALES");
  });

  it("strips the Meta ODAX OUTCOME_ prefix", () => {
    expect(normalizeToBlotObjective("OUTCOME_SALES")).toBe("SALES");
    expect(normalizeToBlotObjective("OUTCOME_TRAFFIC")).toBe("TRAFFIC");
  });

  it("maps legacy Meta enums to the Blot 5 (the dogfood-surfaced gap)", () => {
    expect(normalizeToBlotObjective("LEAD_GENERATION")).toBe("LEADS");
    expect(normalizeToBlotObjective("CONVERSIONS")).toBe("SALES");
    expect(normalizeToBlotObjective("LINK_CLICKS")).toBe("TRAFFIC");
    expect(normalizeToBlotObjective("POST_ENGAGEMENT")).toBe("ENGAGEMENT");
    expect(normalizeToBlotObjective("BRAND_AWARENESS")).toBe("AWARENESS");
    expect(normalizeToBlotObjective("REACH")).toBe("AWARENESS");
  });

  it("maps human display labels (space-separated)", () => {
    expect(normalizeToBlotObjective("Lead Generation")).toBe("LEADS");
    expect(normalizeToBlotObjective("Link Clicks")).toBe("TRAFFIC");
    expect(normalizeToBlotObjective("Brand Awareness")).toBe("AWARENESS");
  });

  it("returns null for null/unknown so callers can decide", () => {
    expect(normalizeToBlotObjective(null)).toBeNull();
    expect(normalizeToBlotObjective("")).toBeNull();
    expect(normalizeToBlotObjective("APP_INSTALLS")).toBeNull(); // not one of the Blot 5
  });
});
