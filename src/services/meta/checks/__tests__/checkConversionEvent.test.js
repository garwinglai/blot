import { describe, it, expect, vi, beforeEach } from "vitest";

const breakdown = vi.fn();
const names = vi.fn();
vi.mock("@/services/meta/pixelStats", async (orig) => ({
  ...(await orig()),
  getPixelEventBreakdown: (...a) => breakdown(...a),
  getPixelEventNames: (...a) => names(...a),
}));
const { checkConversionEvent } = await import("../checkConversionEvent");

// Pixel 1111146234549821: every button fires a custom name, standard Lead never has.
const LIVE_NAMES = [
  { name: "PageView", count: 5227, standard: true },
  { name: "Lead | Try Free", count: 30, standard: false },
  { name: "Lead | Free Analaysis", count: 12, standard: false },
];
// These cases exercise the PIXEL path, which is only reached once an event has
// been chosen — an unset event is its own blocker now (see the objective-change
// block below), so the fixture names one unless a case overrides it.
const run = (planData) => checkConversionEvent({
  planData: { optimization_event: "LEAD", ...planData },
  objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
});

beforeEach(() => {
  breakdown.mockResolvedValue({ PAGEVIEW: 5227, LEADTRYFREE: 30, LEADFREEANALAYSIS: 12 });
  names.mockResolvedValue(LIVE_NAMES);
});

describe("blocking", () => {
  it("blocks a launch until the owner picks", async () => {
    const g = await run({});
    expect(g.severity).toBe("hard");
    expect(g.ok).toBe(false);
    expect(g.meta.candidates.map((c) => c.name)).toEqual(["Lead | Try Free", "Lead | Free Analaysis"]);
  });

  it("opens once a custom event is confirmed", async () => {
    const g = await run({ optimization_custom_event: "Lead | Try Free", conversion_event_confirmed_at: "2026-08-20T00:00:00Z" });
    expect(g.ok).toBe(true);
    expect(g.detail).toContain("Lead | Try Free");
  });

  // ⚠️ CONFIRMING THE STANDARD EVENT IS A REAL ANSWER. The gate exists so the
  // owner LOOKED, not to force a change — and without the timestamp there is no
  // way to tell "chose the standard event" from "never opened this".
  it("opens when the owner confirms the standard event instead", async () => {
    const g = await run({ optimization_custom_event: null, conversion_event_confirmed_at: "2026-08-20T00:00:00Z" });
    expect(g.ok).toBe(true);
    expect(g.detail).toContain("standard lead event");
  });

  it("stays shut on a pick with no confirmation stamp", async () => {
    expect((await run({ optimization_custom_event: "Lead | Try Free" })).ok).toBe(false);
  });
});

describe("never blocks on something the owner cannot answer", () => {
  /**
   * ⚠️ ALREADY-FIRING PASSES BUT STAYS ON THE PAGE. This asserted `soft`, which
   * drops the row entirely — so the option list appeared to change with the
   * selection: pick an event the pixel never sent and you got a picker, pick one
   * it does send and the whole row vanished along with every other option. The
   * owner could not see the alternatives, or switch, without first re-breaking
   * their setup. Non-blocking is the rule; invisible was the bug.
   */
  it("passes without blocking when the standard event is already firing, and stays visible", async () => {
    breakdown.mockResolvedValue({ PAGEVIEW: 100, LEAD: 12 });
    const g = await run({});
    expect(g.ok).toBe(true);                       // never blocks
    expect(g.severity).toBe("hard");               // but is rendered
    expect(g.meta.alreadyFiring).toBe(true);
    expect(g.detail).toContain("standard lead event");
  });

  it("offers the full candidate list even when nothing needs fixing", async () => {
    breakdown.mockResolvedValue({ PAGEVIEW: 100, LEAD: 12 });
    const settled = await run({});
    breakdown.mockResolvedValue({ PAGEVIEW: 5227, LEADTRYFREE: 30, LEADFREEANALAYSIS: 12 });
    const unsettled = await run({});
    // Same options either way — the list is the pixel's, not the selection's.
    expect(settled.meta.candidates).toEqual(unsettled.meta.candidates);
  });

  it("goes soft when the pixel offers nothing to pick", async () => {
    breakdown.mockResolvedValue({ PAGEVIEW: 100 });
    names.mockResolvedValue([{ name: "PageView", count: 100, standard: true }]);
    expect((await run({})).severity).toBe("soft");
  });

  it("goes soft on a cold pixel — checkPixel owns that", async () => {
    breakdown.mockResolvedValue({});
    expect((await run({})).severity).toBe("soft");
  });

  it("goes soft when the stats call fails, rather than blocking on a bad read", async () => {
    breakdown.mockResolvedValue(null);
    expect((await run({})).severity).toBe("soft");
  });

  it("goes soft with no pixel at all", async () => {
    const g = await checkConversionEvent({ planData: {}, objective: "OUTCOME_LEADS", pixelId: null, accessToken: "tok" });
    expect(g.severity).toBe("soft");
  });
});

describe("after the owner changes the objective", () => {
  // buildObjectiveUpdate clears the event because the old one is illegal under
  // the new objective. That cleared state must BLOCK, not quietly default —
  // substituting a default is the same silent substitution this gate exists for.
  it("blocks when no conversion event is chosen", async () => {
    const g = await checkConversionEvent({
      planData: {}, objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.severity).toBe("hard");
    expect(g.ok).toBe(false);
    expect(g.title).toBe("Set your conversion event first");
    expect(g.meta.unset).toBe(true);
  });

  /**
   * ⚠️ AND IT OFFERS NO PIXEL EVENTS WHILE UNSET. "Which of your events counts
   * as a purchase" has no subject until something says the campaign wants
   * purchases, so listing the pixel's events here invites an answer to a
   * question whose premise is missing — the owner picks one, believes the
   * decision is made, and the real target is still unset on the Ad sets tab.
   * No options, and no pixel read to build them from.
   */
  it("offers nothing to pick, and does not read the pixel to say so", async () => {
    breakdown.mockClear();
    const g = await checkConversionEvent({
      planData: {}, objective: "OUTCOME_SALES", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.meta.candidates).toEqual([]);
    expect(breakdown).not.toHaveBeenCalled();
  });

  /**
   * ⚠️ AND IT MUST NOT NAME AN EVENT NOBODY CHOSE. Unset resolved through
   * legalOptimizationEvent to the objective's default, so a Sales plan was
   * titled "Pick what counts as a purchase" before the owner had asked for
   * purchases — the silent default showing up as copy.
   */
  it("does not describe the conversion as the objective's default", async () => {
    const g = await checkConversionEvent({
      planData: {}, objective: "OUTCOME_SALES", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.meta.label).toBe("conversion");
    expect(JSON.stringify(g)).not.toMatch(/purchase/i);
  });

  it("points at the Ad sets tab as the fix", async () => {
    const g = await checkConversionEvent({
      planData: {}, objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.detail).toMatch(/Ad sets tab/);
  });

  // Upper-funnel campaigns optimise on a delivery goal, not a pixel conversion,
  // so an unset event there is not this gate's business.
  it("stays out of the way for upper-funnel objectives", async () => {
    for (const o of ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"]) {
      const g = await checkConversionEvent({ planData: {}, objective: o, pixelId: "px_1", accessToken: "tok" });
      expect(g.severity).toBe("soft");
    }
  });

  it("clears again once the owner picks for the new objective", async () => {
    const g = await checkConversionEvent({
      planData: { optimization_event: "COMPLETE_REGISTRATION", conversion_event_confirmed_at: "2026-08-20T00:00:00Z" },
      objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.title).not.toBe("Pick a conversion event");
  });
});

describe("the event Meta keeps on the AD SET", () => {
  // ⚠️ THE AD SETS TAB WRITES THERE, NOT ON THE PLAN. Reading only
  // planData.optimization_event meant the gate said "Pick a conversion event"
  // however many times the owner picked one.
  it("sees a choice made on the ad set", async () => {
    const g = await checkConversionEvent({
      planData: { campaigns: [{ ad_sets: [{ optimization_event: "COMPLETE_REGISTRATION" }] }] },
      objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.title).not.toBe("Pick a conversion event");
    expect(g.meta.label).toBe("registration");
  });

  it("still blocks when no ad set has one either", async () => {
    const g = await checkConversionEvent({
      planData: { campaigns: [{ ad_sets: [{}, {}] }] },
      objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.title).toBe("Set your conversion event first");
  });

  it("prefers the ad set over a stale plan-level value", async () => {
    const g = await checkConversionEvent({
      planData: {
        optimization_event: "LEAD",
        campaigns: [{ ad_sets: [{ optimization_event: "SUBSCRIBE" }] }],
      },
      objective: "OUTCOME_LEADS", pixelId: "px_1", accessToken: "tok",
    });
    expect(g.meta.label).toBe("subscription");
  });
});
