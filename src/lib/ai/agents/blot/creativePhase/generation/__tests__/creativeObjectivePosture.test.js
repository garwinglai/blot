import { describe, it, expect } from "vitest";
import {
  creativeObjectivePosture,
  isUpperFunnelPosture,
} from "../creativeObjectivePosture.js";

describe("creativeObjectivePosture", () => {
  it("returns the SALES posture for a sales objective", () => {
    const p = creativeObjectivePosture("SALES");
    expect(p.label).toBe("Sales");
    expect(p.cta_guidance).toMatch(/SHOP_NOW/);
  });

  it("returns the LEADS posture and forbids buy CTAs", () => {
    const p = creativeObjectivePosture("LEADS");
    expect(p.label).toBe("Leads");
    expect(p.cta_guidance).toMatch(/SIGN_UP/);
    expect(p.cta_guidance).toMatch(/Never SHOP_NOW/i);
  });

  it("returns the TRAFFIC posture keyed on the click, not a purchase", () => {
    const p = creativeObjectivePosture("TRAFFIC");
    expect(p.label).toBe("Traffic");
    expect(p.drives).toMatch(/click/i);
    expect(p.cta_guidance).toMatch(/LEARN_MORE/);
  });

  it("returns the AWARENESS posture with no hard ask", () => {
    const p = creativeObjectivePosture("AWARENESS");
    expect(p.label).toBe("Awareness");
    expect(p.ask_framing).toMatch(/no hard ask/i);
  });

  it("returns the ENGAGEMENT posture", () => {
    const p = creativeObjectivePosture("ENGAGEMENT");
    expect(p.label).toBe("Engagement");
  });

  it("strips the OUTCOME_ prefix (Meta format)", () => {
    expect(creativeObjectivePosture("OUTCOME_TRAFFIC").label).toBe("Traffic");
    expect(creativeObjectivePosture("OUTCOME_SALES").label).toBe("Sales");
  });

  it("is case-insensitive", () => {
    expect(creativeObjectivePosture("traffic").label).toBe("Traffic");
  });

  it("defaults to SALES for null/unknown so the purchase funnel is preserved", () => {
    expect(creativeObjectivePosture(null).label).toBe("Sales");
    expect(creativeObjectivePosture(undefined).label).toBe("Sales");
    expect(creativeObjectivePosture("NONSENSE").label).toBe("Sales");
  });
});

describe("isUpperFunnelPosture", () => {
  it("is true for traffic, awareness, engagement (both formats)", () => {
    expect(isUpperFunnelPosture("TRAFFIC")).toBe(true);
    expect(isUpperFunnelPosture("AWARENESS")).toBe(true);
    expect(isUpperFunnelPosture("ENGAGEMENT")).toBe(true);
    expect(isUpperFunnelPosture("OUTCOME_TRAFFIC")).toBe(true);
  });

  it("is false for sales and leads", () => {
    expect(isUpperFunnelPosture("SALES")).toBe(false);
    expect(isUpperFunnelPosture("LEADS")).toBe(false);
    expect(isUpperFunnelPosture(null)).toBe(false);
  });
});
