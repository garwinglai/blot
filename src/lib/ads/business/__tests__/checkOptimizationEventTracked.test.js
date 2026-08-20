/**
 * "Your pixel has never recorded a purchase" is the most expensive silent failure Blot can
 * catch: Meta optimizes for whatever the pixel reports, so the whole budget can chase the
 * wrong action while every launch gate reads green.
 *
 * It now runs on the Review page as well as at push, which raises the stakes on FALSE alarms —
 * a warning shown on every campaign is one nobody reads. These pin the silence guarantees.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const getPixelEventBreakdown = vi.fn();

vi.mock("@/services/meta/pixelStats", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, getPixelEventBreakdown: (...a) => getPixelEventBreakdown(...a) };
});

const { checkOptimizationEventTracked } = await import("../preLaunchChecks");

const run = (planData, objective) =>
  checkOptimizationEventTracked(planData, objective, "pixel_1", "token");

beforeEach(() => getPixelEventBreakdown.mockReset());

describe("stays silent when it cannot be sure", () => {
  it("says nothing when the breakdown call fails", async () => {
    getPixelEventBreakdown.mockResolvedValue(null);
    expect(await run({ optimization_event: "PURCHASE" }, "OUTCOME_SALES")).toBeNull();
  });

  it("says nothing when the pixel has fired nothing at all (cold start owns that case)", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PURCHASE: 0, PAGEVIEW: 0 });
    expect(await run({ optimization_event: "PURCHASE" }, "OUTCOME_SALES")).toBeNull();
  });

  it("says nothing when the event IS being tracked", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PURCHASE: 42, PAGEVIEW: 900 });
    expect(await run({ optimization_event: "PURCHASE" }, "OUTCOME_SALES")).toBeNull();
  });
});

describe("warns only on a confirmed blind spot", () => {
  it("catches a live pixel that has never recorded the purchase it will optimize for", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PAGEVIEW: 5000, VIEWCONTENT: 300, PURCHASE: 0 });
    const warning = await run({ optimization_event: "PURCHASE" }, "OUTCOME_SALES");

    expect(warning).toBeTruthy();
    expect(warning.type).toBe("pixel_event");
    expect(warning.title).toMatch(/purchase/i);
    // Says WHY it matters in the owner's terms, not just that a number is zero.
    expect(warning.reason).toMatch(/Meta learns from what your pixel sends/i);
    // And says they can go. A warning nobody can clear is a blocker wearing a
    // warning's clothes — the owner is the one who knows if the pixel is new.
    expect(warning.reason).toMatch(/safe to launch/i);
    expect(warning.steps.length).toBeGreaterThan(0);
  });

  it("checks LEAD for a leads campaign, not the plan's sales event", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PAGEVIEW: 5000, LEAD: 0 });
    const warning = await run({ optimization_event: "PURCHASE" }, "OUTCOME_LEADS");
    expect(warning.title).toMatch(/lead/i);
  });

  it("stays quiet for a leads campaign whose pixel does record leads", async () => {
    getPixelEventBreakdown.mockResolvedValue({ PAGEVIEW: 5000, LEAD: 12 });
    expect(await run({ optimization_event: "PURCHASE" }, "OUTCOME_LEADS")).toBeNull();
  });
});
