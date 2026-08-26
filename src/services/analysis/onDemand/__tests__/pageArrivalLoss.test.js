import { describe, it, expect } from "vitest";
import { pageArrivalLoss, MIN_ARRIVAL_CLICKS } from "../gatherFacts";

/**
 * The live dogfood campaign, read from Meta on 2026-08-26: 62 link clicks, 44
 * landing page views, $342.91 spent. Eighteen people were paid for and never saw
 * a word. This is the only page-speed number on the whole fact sheet that is a
 * COUNT rather than a simulation.
 */
const LIVE = { linkClicks: 62, clicks: 102, funnel: { landing_page_views: 44 } };

describe("people who were paid for and never arrived", () => {
  it("counts the loss and prices it", () => {
    expect(pageArrivalLoss(LIVE, 34291)).toEqual({
      link_clicks: 62, page_views: 44, lost: 18, lost_pct: 29, wasted_cents: 9955,
    });
  });

  /**
   * ⚠️ DIVIDE BY LINK CLICKS, NEVER ALL CLICKS. `clicks` counts reactions, comments,
   * expands and profile taps, none of which ever open the page — using it here would
   * manufacture a leak on every campaign that got engagement. On this fixture it
   * would report 57% lost instead of 29%.
   */
  it("ignores reactions and comments, which never open a page", () => {
    expect(pageArrivalLoss(LIVE, 0).lost_pct).toBe(29);
  });

  /** lpv above clicks is Meta's view-through credit, not a negative loss. */
  it("reports nobody lost rather than a negative, when views exceed clicks", () => {
    const out = pageArrivalLoss({ linkClicks: 40, funnel: { landing_page_views: 47 } }, 10000);
    expect(out.lost).toBe(0);
    expect(out.wasted_cents).toBe(0);
  });
});

describe("when it must stay silent", () => {
  /** ⚠️ NO EVENT IS UNKNOWN, NOT ZERO. An instant form has no landing page at all. */
  it("says nothing when Meta reports no landing-page-view event", () => {
    expect(pageArrivalLoss({ linkClicks: 500, funnel: {} }, 50000)).toBe(null);
    expect(pageArrivalLoss({ linkClicks: 500 }, 50000)).toBe(null);
  });

  it("says nothing on delivery too thin for a ratio to mean anything", () => {
    const thin = { linkClicks: MIN_ARRIVAL_CLICKS - 1, funnel: { landing_page_views: 1 } };
    expect(pageArrivalLoss(thin, 5000)).toBe(null);
  });

  it("speaks the moment there is enough delivery", () => {
    const enough = { linkClicks: MIN_ARRIVAL_CLICKS, funnel: { landing_page_views: 20 } };
    expect(pageArrivalLoss(enough, 5000)?.lost).toBe(5);
  });
});
