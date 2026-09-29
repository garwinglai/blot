import { describe, it, expect, vi } from "vitest";

const searched = vi.fn();
const recalled = vi.fn();
vi.mock("@/lib/ai/agents/strategist/funnelEstimatorGrounded", () => ({ funnelEstimatorGrounded: (args) => searched(args) }));
vi.mock("@/lib/ai/agents/strategist/funnelEstimator", () => ({ funnelEstimator: (args) => recalled(args) }));

import { buildFunnelProjection } from "../funnelProjection";
import { researchLabels as L } from "@/lib/ads/campaignFlow/research/researchLabels";

const band = (mid) => ({ low: mid * 0.8, mid, high: mid * 1.2, sources: [] });

describe("buildFunnelProjection", () => {
  /** Live 2026-09-14: unnamed, a free trial signup was estimated at a purchase's conversion rate and priced above the paid sale. */
  it("names the event each objective converts on", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: band(1500), ctr_pct: band(1), cvr_pct: band(2) }));
    const product = { industry: "Technology & SaaS", productType: "subscription", priceCents: 5900, estimate };
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_LEADS" });
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_SALES" });
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_TRAFFIC" });
    expect(estimate.mock.calls.map(([args]) => args.intent.planned_optimization_event)).toEqual(["LEAD", "PURCHASE", "LANDING_PAGE_VIEWS"]);
  });

  it("tells the checklist which sites the searched price rests on", async () => {
    const cited = (...urls) => ({ ...band(1500), sources: urls.map((url) => ({ name: "Benchmarks", year: 2025, url })) });
    searched.mockResolvedValueOnce({
      cpm_cents: cited("https://www.superads.ai/cpm", "https://adamigo.ai/b"), ctr_pct: cited("https://superads.ai/ctr"), cvr_pct: cited("https://aimers.io/cvr"),
    });
    const done = vi.fn();
    await buildFunnelProjection({ industry: "Technology & SaaS", productType: "subscription", priceCents: 5900, metaObjective: "OUTCOME_LEADS", progress: { start: vi.fn(), done } });
    expect(done).toHaveBeenCalledWith({ basis: "searched", publishers: ["superads.ai", "adamigo.ai", "aimers.io"] });
    expect(L.benchmarks.found({ noun: "lead", ...done.mock.calls[0][0] })).toBe("Found 3 benchmark reports on what a lead costs: superads.ai, adamigo.ai, aimers.io");
  });

  it("never prices engagement from memory: with no page reporting the rate, it prices nothing", async () => {
    searched.mockResolvedValueOnce({ declined: true });
    const out = await buildFunnelProjection({ industry: "Technology & SaaS", productType: "subscription", priceCents: 5900, metaObjective: "OUTCOME_ENGAGEMENT" });
    expect(out).toBeNull();
    expect(recalled).not.toHaveBeenCalled();
  });

  it("says so when nothing searched backs the price and it falls back to memory", async () => {
    searched.mockResolvedValueOnce({ declined: true });
    recalled.mockResolvedValueOnce({ cpm_cents: band(1500), ctr_pct: band(1), cvr_pct: band(2) });
    const done = vi.fn();
    const out = await buildFunnelProjection({ industry: "Technology & SaaS", productType: "subscription", priceCents: 5900, metaObjective: "OUTCOME_LEADS", progress: { start: vi.fn(), done } });
    expect(out.basis).toBe("recalled");
    expect(L.benchmarks.found({ noun: "lead", ...done.mock.calls[0][0] })).toBe("No benchmark report backed what a lead costs, so it's estimated from memory");
  });
});

describe("buildFunnelProjection on attention objectives", () => {
  const product = { industry: "Beauty", productType: "physical_product", priceCents: 4800 };
  const rate = (low, mid, high) => ({ low, mid, high, confidence: "moderate", sources: [] });

  it("prices awareness per 1,000 people reached as CPM x frequency, asking for only those two", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: rate(1000, 1500, 2000), frequency: rate(1.2, 1.6, 2) }));
    const p = await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_AWARENESS", estimate });
    expect(estimate.mock.calls[0][0].intent.planned_optimization_event).toBe("REACH");
    // CPM and frequency spread together, not paired at their extremes ($12 to $40).
    expect(p).toMatchObject({ projected_cpa_cents: 2400, range: { low: 1460, mid: 2400, high: 3454 }, recommended_daily_cents: null });
  });

  it("prices engagement per engagement as CPM / (10 x rate), the two rates spread together", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: rate(1000, 1500, 2000), engagement_rate_pct: rate(2, 3, 5) }));
    const p = await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_ENGAGEMENT", estimate });
    expect(p.range).toEqual({ low: 26.05, mid: 50, high: 82.2 });
  });

  it("prices awareness and engagement without a product type or price, which only shape a conversion", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: rate(1000, 1500, 2000), frequency: rate(1.2, 1.6, 2) }));
    const p = await buildFunnelProjection({ industry: "Apparel & Footwear", productType: null, priceCents: null, metaObjective: "OUTCOME_AWARENESS", estimate });
    expect(p.projected_cpa_cents).toBe(2400);
    expect(await buildFunnelProjection({ industry: "Apparel & Footwear", productType: null, priceCents: 9800, metaObjective: "OUTCOME_SALES", estimate })).toBeNull();
  });

  it("returns nothing when the rate it is built from is missing", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: rate(1000, 1500, 2000), frequency: null }));
    expect(await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_AWARENESS", estimate })).toBeNull();
  });
});
