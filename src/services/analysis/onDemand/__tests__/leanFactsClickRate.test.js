/**
 * Which click rate the analysis prompt is handed.
 *
 * ⚠️ ONE FACT SHEET USED TO CALL TWO DIFFERENT NUMBERS "ctr". At campaign level `metricSnapshot`
 * deliberately computes ctr_pct from LINK clicks so it matches the funnel and the benchmarks. Per
 * ad, Meta's `insights.ctr` — every click, including likes, comments and profile taps — came
 * through under the same bare name.
 *
 * Measured on blot.dev's own paused campaign: the refund ad is 4.90% all-clicks and 2.99% link. Two
 * consecutive reads of that identical data printed a table headed "Link CTR" reading 4.9 / 5.1 / 2.8
 * on one run and 3.0 / 3.2 / 1.5 on the next. The second is right. The first inflated every ad's
 * click rate by about 60%, stated it as fact, and compared it to a link-click benchmark.
 */
import { describe, it, expect } from "vitest";
import { leanFactsForPrompt } from "../reason";

const ad = (over = {}) => ({
  ref: "ad:0",
  name: "Refund challenge",
  spend: 168.66,
  impressions: 1103,
  clicks: 54,
  ctr: 4.895739, // Meta's own: 54 / 1103
  imageUrl: "https://scontent.example/very-long-signed-url",
  funnel: { link_clicks: 33, link_ctr_pct: 2.99, landing_page_views: 28 },
  ...over,
});

describe("leanFactsForPrompt — the two click rates are named for what they count", () => {
  it("renames Meta's all-clicks rate so it cannot be read as the link rate", () => {
    const [a] = leanFactsForPrompt({ ads: [ad()] }).ads;
    expect(a.all_clicks_ctr_pct).toBe(4.895739);
    // The bare name is gone: it is the one a model reaches for when writing "CTR".
    expect(a.ctr).toBeUndefined();
  });

  it("lifts the link rate beside it, out of the funnel object", () => {
    const [a] = leanFactsForPrompt({ ads: [ad()] }).ads;
    expect(a.link_ctr_pct).toBe(2.99);
    // Still in its original home too — nothing downstream of `funnel` changes.
    expect(a.funnel.link_ctr_pct).toBe(2.99);
  });

  it("carries null rather than a wrong number when Meta reported neither", () => {
    const [a] = leanFactsForPrompt({ ads: [ad({ ctr: undefined, funnel: null })] }).ads;
    expect(a.all_clicks_ctr_pct).toBeNull();
    expect(a.link_ctr_pct).toBeNull();
  });

  // The reason this function exists at all — the long signed URLs ride as image parts.
  it("still strips the image URLs and the raw per-day arrays", () => {
    const lean = leanFactsForPrompt({ ads: [ad()], daily_series: [1, 2, 3] });
    expect(lean.ads[0].imageUrl).toBeUndefined();
    expect(lean.daily_series).toBeUndefined();
  });

  it("leaves a fact sheet with no ads alone", () => {
    expect(leanFactsForPrompt({ ads: null }).ads).toBeNull();
  });
});
