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
    for (const o of ["LEADS", "AWARENESS", "ENGAGEMENT", "APP_INSTALLS", undefined, null]) {
      expect(planUsesWebsiteDestination(o)).toBe(false);
    }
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
