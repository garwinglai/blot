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
    expect(pageArrivalLoss(LIVE, 34291)).toMatchObject({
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


/**
 * ⚠️ THE RAW LOSS IS NOT A FINDING AND CALLING IT ONE COSTS THE READER'S TRUST.
 *
 * Every campaign ever run loses a slice of clicks before the page draws — mis-taps,
 * changed minds, lost signal. The live campaign lost 28% against a benchmark of
 * 30%, so it was arriving BETTER than par, and the first version of this shouted
 * "17 clicks wasted, $93" into the top of its report. The analyst overrode the
 * instruction, correctly. The finding is the EXCESS over normal, or nothing.
 */
describe("only the excess over normal is a finding", () => {
  const BAND = 0.698; // the account's own lpv_per_click benchmark

  it("stays quiet when arrival beats the benchmark", () => {
    const out = pageArrivalLoss(LIVE, 34291, BAND); // 44/62 = 71%, above the band
    expect(out.worse_than_expected).toBe(false);
    expect(out.excess_lost).toBe(0);
    expect(out.expected_pct).toBe(30);
  });

  it("stays quiet on normal jitter just under the benchmark", () => {
    const near = { linkClicks: 100, funnel: { landing_page_views: 66 } }; // 66% vs 69.8%
    expect(pageArrivalLoss(near, 10000, BAND).worse_than_expected).toBe(false);
  });

  it("speaks when the page is genuinely losing more than its peers", () => {
    const bad = { linkClicks: 100, funnel: { landing_page_views: 40 } }; // 40% vs 69.8%
    const out = pageArrivalLoss(bad, 10000, BAND);
    expect(out.worse_than_expected).toBe(true);
    expect(out.excess_lost).toBe(30); // 60 lost, but only 30 beyond normal
    expect(out.excess_wasted_cents).toBe(3000); // and only those are chargeable
  });

  /** With no benchmark there is no way to know what is normal, so claim nothing. */
  it("refuses to judge without a benchmark", () => {
    const out = pageArrivalLoss(LIVE, 34291, null);
    expect(out.worse_than_expected).toBe(null);
    expect(out.excess_lost).toBe(null);
  });
});
