import { describe, it, expect, vi } from "vitest";
import { buildFunnelProjection } from "../funnelProjection";

const band = (mid) => ({ low: mid * 0.8, mid, high: mid * 1.2, sources: [] });

describe("buildFunnelProjection", () => {
  /** Live 2026-09-14: unnamed, a free trial signup was estimated at a purchase's conversion rate and priced above the paid sale. */
  it("names the event each objective converts on", async () => {
    const estimate = vi.fn(async () => ({ cpm_cents: band(1500), ctr_pct: band(1), cvr_pct: band(2) }));
    const product = { industry: "Technology & SaaS", productType: "subscription", priceCents: 5900, estimate };
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_LEADS" });
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_SALES" });
    await buildFunnelProjection({ ...product, metaObjective: "OUTCOME_TRAFFIC" });
    expect(estimate.mock.calls.map(([args]) => args.intent.planned_optimization_event)).toEqual(["LEAD", "PURCHASE", null]);
  });
});
