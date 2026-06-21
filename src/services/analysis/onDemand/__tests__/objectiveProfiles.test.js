import { describe, it, expect } from "vitest";
import { profileForObjective, isTrackedObjective } from "../objectiveProfiles";

describe("profileForObjective", () => {
  it("maps ODAX outcome objectives", () => {
    expect(profileForObjective("OUTCOME_SALES").key).toBe("sales");
    expect(profileForObjective("OUTCOME_LEADS").key).toBe("leads");
    expect(profileForObjective("OUTCOME_TRAFFIC").key).toBe("traffic");
    expect(profileForObjective("OUTCOME_ENGAGEMENT").key).toBe("engagement");
    expect(profileForObjective("OUTCOME_AWARENESS").key).toBe("awareness");
    expect(profileForObjective("OUTCOME_APP_PROMOTION").key).toBe("app");
  });

  it("maps legacy objectives", () => {
    expect(profileForObjective("CONVERSIONS").key).toBe("sales");
    expect(profileForObjective("PRODUCT_CATALOG_SALES").key).toBe("sales");
    expect(profileForObjective("LEAD_GENERATION").key).toBe("leads");
    expect(profileForObjective("LINK_CLICKS").key).toBe("traffic");
    expect(profileForObjective("POST_ENGAGEMENT").key).toBe("engagement");
    expect(profileForObjective("BRAND_AWARENESS").key).toBe("awareness");
    expect(profileForObjective("APP_INSTALLS").key).toBe("app");
  });

  it("defaults to sales when objective is unknown or missing", () => {
    expect(profileForObjective(null).key).toBe("sales");
    expect(profileForObjective("SOMETHING_NEW").key).toBe("sales");
  });

  it("only sales carries revenue", () => {
    expect(profileForObjective("OUTCOME_SALES").revenue).toBe(true);
    expect(profileForObjective("OUTCOME_LEADS").revenue).toBe(false);
    expect(profileForObjective("OUTCOME_AWARENESS").revenue).toBe(false);
  });
});

describe("isTrackedObjective", () => {
  it("is true for objectives whose result is tracked off-platform", () => {
    expect(isTrackedObjective("OUTCOME_SALES")).toBe(true);
    expect(isTrackedObjective("OUTCOME_LEADS")).toBe(true);
    expect(isTrackedObjective("OUTCOME_APP_PROMOTION")).toBe(true);
  });

  it("is false for on-platform objectives", () => {
    expect(isTrackedObjective("OUTCOME_TRAFFIC")).toBe(false);
    expect(isTrackedObjective("OUTCOME_ENGAGEMENT")).toBe(false);
    expect(isTrackedObjective("OUTCOME_AWARENESS")).toBe(false);
  });
});
