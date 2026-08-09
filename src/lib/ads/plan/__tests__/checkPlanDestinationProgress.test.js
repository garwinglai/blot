/**
 * The build checklist's "Checking your landing page" row is only honest if it lights when work
 * really starts and never when the check is going to bail. These pin that contract at the two
 * ends: the predicate both call sites share, and exactly when onStart fires.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapeMock = vi.fn();
const generateMock = vi.fn();

vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...a) => generateMock(...a) }));

const { checkPlanDestination, planUsesWebsiteDestination } = await import("../checkPlanDestination");

const planWith = (landing_url) => ({ product_focus: { name: "Glow Serum", price_cents: 4800, landing_url } });
const run = (over = {}) => {
  const onStart = vi.fn();
  return checkPlanDestination({
    planData: planWith("https://shop.com/serum"),
    businessUrl: "https://shop.com",
    usesWebsiteDestination: true,
    objective: "SALES",
    onStart,
    ...over,
  }).then((r) => ({ notes: r.notes, check: r.check, onStart }));
};

beforeEach(() => {
  scrapeMock.mockReset();
  generateMock.mockReset();
  scrapeMock.mockResolvedValue({ markdown: "Glow Serum $48. Add to cart." });
  generateMock.mockResolvedValue({ object: { findings: [] } });
});

describe("planUsesWebsiteDestination — the one predicate both call sites read", () => {
  it("is true for the objectives that send clicks to a page", () => {
    expect(planUsesWebsiteDestination("SALES")).toBe(true);
    expect(planUsesWebsiteDestination("TRAFFIC")).toBe(true);
  });

  it("is false for everything else, so no checklist row is promised", () => {
    for (const o of ["AWARENESS", "ENGAGEMENT", "APP_INSTALLS", undefined, null]) {
      expect(planUsesWebsiteDestination(o)).toBe(false);
    }
  });

  // The gap this closes: a leads campaign optimizing an on-site form spends on clicks to a real
  // page exactly like a sales campaign does, and gating on the objective alone never opened it.
  describe("LEADS splits on the destination, not the objective", () => {
    it("checks the page when the ad set converts on the website", () => {
      expect(planUsesWebsiteDestination("LEADS", { ad_sets: [{ conversion_location: "WEBSITE" }] })).toBe(true);
      expect(planUsesWebsiteDestination("LEADS", { ad_sets: [{ optimization_goal: "OFFSITE_CONVERSIONS" }] })).toBe(true);
      expect(planUsesWebsiteDestination("LEADS", { lead_conversion_location: "WEBSITE" })).toBe(true);
    });

    it("skips a native in-ad form, which has no page to open", () => {
      expect(planUsesWebsiteDestination("LEADS", { ad_sets: [{ conversion_location: "INSTANT_FORM" }] })).toBe(false);
      expect(planUsesWebsiteDestination("LEADS", { ad_sets: [{ optimization_goal: "LEAD_GENERATION" }] })).toBe(false);
    });

    // No plan to read is the early-intake case. Defaulting to "no page" keeps the checklist row
    // off rather than promising a check that would then find nothing to open.
    it("defaults to no page when the plan says nothing yet", () => {
      expect(planUsesWebsiteDestination("LEADS")).toBe(false);
      expect(planUsesWebsiteDestination("LEADS", {})).toBe(false);
    });
  });

  it("reads objectives that still carry Meta's OUTCOME_ prefix", () => {
    expect(planUsesWebsiteDestination("OUTCOME_SALES")).toBe(true);
    expect(planUsesWebsiteDestination("OUTCOME_LEADS", { lead_conversion_location: "WEBSITE" })).toBe(true);
  });
});

describe("onStart — the checklist row only lights on real work", () => {
  it("fires once when the check commits to a URL", async () => {
    const { onStart } = await run();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("still fires for a destination that isn't a web page — that verdict IS the check", async () => {
    const { onStart, notes } = await run({ planData: planWith("myapp://deeplink") });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(notes[0].key).toBe("plan_destination_not_a_web_page");
  });

  it("does NOT fire when the objective has no page — the row is never shown for these", async () => {
    const { onStart } = await run({ usesWebsiteDestination: false });
    expect(onStart).not.toHaveBeenCalled();
  });

  it("does NOT fire when there is no URL to check, so the row can't stall", async () => {
    const { onStart } = await run({ planData: planWith(null), businessUrl: null });
    expect(onStart).not.toHaveBeenCalled();
  });

  it("a throwing callback never takes the build down with it", async () => {
    const boom = vi.fn(() => { throw new Error("stream closed"); });
    const result = await checkPlanDestination({
      planData: planWith("https://shop.com/serum"),
      businessUrl: null,
      usesWebsiteDestination: true,
      objective: "SALES",
      onStart: boom,
    });
    expect(boom).toHaveBeenCalled();
    expect(result.notes).toEqual([]); // the check still ran to completion
    expect(result.check.status).toBe("clean");
    expect(scrapeMock).toHaveBeenCalled();
  });

  it("is optional — callers with no stream pass nothing and the check still runs", async () => {
    const result = await checkPlanDestination({
      planData: planWith("https://shop.com/serum"),
      businessUrl: null,
      usesWebsiteDestination: true,
      objective: "SALES",
    });
    expect(result.notes).toEqual([]);
    expect(result.check.status).toBe("clean");
    expect(scrapeMock).toHaveBeenCalled();
  });
});
