import { describe, it, expect } from "vitest";
import { checkPlausibility } from "../gatherFacts";
import { profileForObjective } from "../objectiveProfiles";

const SALES = profileForObjective("OUTCOME_SALES");
const LEADS = profileForObjective("OUTCOME_LEADS");
const AWARENESS = profileForObjective("OUTCOME_AWARENESS");

const w = (over = {}) => ({
  impressions: 10000,
  clicks: 200,
  linkClicks: 200,
  funnel: { landing_page_views: 150, purchases: 6, leads: 6 },
  ...over,
});

/**
 * ⚠️ A LIE IN THE INPUT SURVIVES EVERY STAGE OF THE READ. An impossible ratio
 * produces a beautiful cost per result and a confident verdict, and the model
 * cannot catch it: handed a fact sheet, its job is to interpret, and an
 * impossible number interprets as an excellent one.
 */
describe("numbers that cannot both be true", () => {
  it("catches more clicks than impressions", () => {
    const p = checkPlausibility(w({ impressions: 100, linkClicks: 400 }), SALES);
    expect(p.flags[0].what).toBe("more clicks than impressions");
    expect(p.flags[0].detail).toContain("400 clicks against 100 impressions");
  });

  it("catches the page loading more often than anyone tapped through", () => {
    const p = checkPlausibility(w({ funnel: { landing_page_views: 500, purchases: 1 } }), SALES);
    expect(p.flags[0].what).toBe("more page loads than clicks");
  });

  /** The live bug: a pixel event firing on a button click, counted as a signup. */
  it("catches every visitor converting, or more", () => {
    const p = checkPlausibility(w({ linkClicks: 40, funnel: { landing_page_views: 30, leads: 47 } }), LEADS);
    expect(p.flags[0].what).toBe("at least as many leads as clicks");
    expect(p.flags[0].detail).toMatch(/view-through/i);
  });

  it("reports every contradiction, not just the first", () => {
    const p = checkPlausibility({ impressions: 10, linkClicks: 100, funnel: { landing_page_views: 400, purchases: 200 } }, SALES);
    expect(p.flags).toHaveLength(3);
  });
});

/**
 * ⚠️ ONLY IMPOSSIBILITIES. A made-up ceiling on "believable" fires on genuinely
 * great campaigns and teaches the owner to ignore the warnings that are real.
 */
describe("silence on everything else", () => {
  it("says nothing about a healthy campaign", () => {
    expect(checkPlausibility(w(), SALES)).toBe(null);
  });

  it("says nothing about an exceptional but possible conversion rate", () => {
    expect(checkPlausibility(w({ linkClicks: 100, funnel: { landing_page_views: 90, purchases: 45 } }), SALES)).toBe(null);
  });

  /** On awareness the result IS the impression-side event, so it outnumbers clicks normally. */
  it("never flags a shallow objective for out-counting its clicks", () => {
    expect(checkPlausibility({ impressions: 50000, linkClicks: 20, reach: 30000, funnel: {} }, AWARENESS)).toBe(null);
  });

  it("stays quiet on a campaign with no delivery rather than dividing by nothing", () => {
    expect(checkPlausibility({ impressions: 0, clicks: 0, linkClicks: 0, funnel: {} }, SALES)).toBe(null);
  });
});
