import { describe, it, expect } from "vitest";
import {
  gatherFacts,
  funnelStages,
  detectBottleneck,
  resolveBenchmarks,
  computeEconomics,
  computeSignificance,
  summarizeTrend,
  detectSignals,
} from "../gatherFacts";

// Helper: a healthy-ish recent window with a full funnel.
function recentWindow(overrides = {}) {
  return {
    impressions: 50000,
    clicks: 750, // 1.5% CTR
    conversions: 30,
    conversionValue: 3000,
    roas: 2.5,
    ctr: 1.5,
    frequency: 1.8,
    funnel: {
      landing_page_views: 600, // 80% of clicks
      add_to_carts: 90, // 15% of LPV
      initiate_checkouts: 45, // 50% of ATC
      purchases: 30, // ~67% of checkout
    },
    ...overrides,
  };
}

describe("funnelStages", () => {
  it("computes per-stage rates from the prior stage", () => {
    const stages = funnelStages(recentWindow());
    const byKey = Object.fromEntries(stages.map((s) => [s.key, s]));
    expect(byKey.impressions.rate).toBeNull();
    expect(byKey.clicks.rate).toBeCloseTo(0.015, 4); // 750 / 50000
    expect(byKey.landing_page_views.rate).toBeCloseTo(0.8, 4); // 600 / 750
    expect(byKey.add_to_carts.rate).toBeCloseTo(0.15, 4); // 90 / 600
    expect(byKey.initiate_checkouts.rate).toBeCloseTo(0.5, 4); // 45 / 90
    expect(byKey.purchases.rate).toBeCloseTo(30 / 45, 4);
  });

  it("returns null rate when the prior stage has zero volume", () => {
    const stages = funnelStages({ impressions: 0, clicks: 0, funnel: {} });
    expect(stages.find((s) => s.key === "clicks").rate).toBeNull();
  });
});

describe("detectBottleneck", () => {
  it("flags the stage with the largest relative shortfall vs benchmark", () => {
    const stages = funnelStages(
      recentWindow({ funnel: { landing_page_views: 600, add_to_carts: 12, initiate_checkouts: 6, purchases: 4 } }),
    );
    // atc_per_lpv = 12/600 = 0.02 vs default 0.10 → 80% shortfall, the worst leak.
    const b = detectBottleneck(stages, {
      ctr: 0.01,
      lpv_per_click: 0.8,
      atc_per_lpv: 0.1,
      checkout_per_atc: 0.5,
      purchase_per_checkout: 0.4,
    });
    expect(b.stage).toBe("add_to_carts");
    expect(b.shortfallPct).toBeGreaterThan(0.5);
  });

  it("returns null when every stage meets or beats benchmark", () => {
    const stages = funnelStages(recentWindow());
    const b = detectBottleneck(stages, {
      ctr: 0.005,
      lpv_per_click: 0.5,
      atc_per_lpv: 0.05,
      checkout_per_atc: 0.3,
      purchase_per_checkout: 0.3,
    });
    expect(b).toBeNull();
  });
});

describe("resolveBenchmarks", () => {
  it("uses the campaign's own lifetime rates when volume is sufficient", () => {
    const lifetime = recentWindow({ impressions: 200000, clicks: 3000 }); // keep 1.5% CTR
    const { source, bands } = resolveBenchmarks(lifetime);
    expect(source).toBe("account_history");
    expect(bands.ctr).toBeCloseTo(0.015, 4);
  });

  it("falls back to defaults for low-volume campaigns", () => {
    const { source, bands } = resolveBenchmarks({ impressions: 100, clicks: 5, funnel: {} });
    expect(source).toBe("default");
    expect(bands.ctr).toBe(0.01);
  });

  it("tags account-history stages as 'your average' and an industry CTR as 'industry'", () => {
    const lifetime = recentWindow({ impressions: 200000, clicks: 3000 }); // usable, 1.5% CTR
    const { bands, meta } = resolveBenchmarks(lifetime, undefined, { ctr: 0.02, confidence: "high", source: "WordStream 2025" });
    expect(bands.ctr).toBeCloseTo(0.02, 4); // industry CTR overrides the band
    expect(meta.ctr.basis).toBe("industry");
    expect(meta.ctr.source).toBe("WordStream 2025");
    expect(meta.lpv_per_click.basis).toBe("account"); // mid-funnel = your average
  });

  it("shows no benchmark badge when there is neither history nor an industry CTR", () => {
    const { meta } = resolveBenchmarks({ impressions: 100, clicks: 5, funnel: {} });
    expect(Object.keys(meta).length).toBe(0);
  });
});

describe("computeEconomics", () => {
  it("judges profitability against break-even when margin is known", () => {
    const econ = computeEconomics(recentWindow({ roas: 2.5 }), { margin_pct: 0.3 });
    expect(econ.margin_known).toBe(true);
    expect(econ.breakeven_roas).toBeCloseTo(3.333, 2);
    expect(econ.profitable).toBe(false); // 2.5 < 3.33 break-even
  });

  it("withholds a profit verdict when margin is unknown (no false 'profitable')", () => {
    const econ = computeEconomics(recentWindow({ roas: 2.5 }), {});
    expect(econ.margin_known).toBe(false);
    expect(econ.breakeven_roas).toBeNull();
    // No margin and no ROAS target = no real break-even. ROAS 1.0 only recovers
    // revenue (not cost of goods), so we must NOT default to "profitable" — that
    // would green-light scaling a money-losing campaign. Profitable stays null.
    expect(econ.profitable).toBeNull();
  });

  it("judges profitability against an explicit ROAS target when margin is unknown", () => {
    const econ = computeEconomics(recentWindow({ roas: 2.5 }), { target_roas: 2 });
    expect(econ.margin_known).toBe(false);
    expect(econ.profitable).toBe(true); // 2.5 >= 2.0 target
  });

  it("falls back to break-even CPA (revenue per order × margin) when ROAS is untracked", () => {
    // $200 spend, 10 purchases → $20 cost per purchase. Price $50, 50% margin →
    // break-even CPA $25. $20 <= $25 → profitable, judged WITHOUT a ROAS number.
    const econ = computeEconomics(
      { spend: 20000, conversions: 10, funnel: { purchases: 10 } },
      { margin_pct: 0.5, price_cents: 5000 },
    );
    expect(econ.roas).toBeNull();
    expect(econ.breakeven_cpa_cents).toBe(2500);
    expect(econ.profitable).toBe(true);
  });

  it("prefers AOV over list price for per-order revenue", () => {
    // AOV $80 (basket) beats the $50 unit price: break-even CPA = $80 × 50% = $40.
    const econ = computeEconomics(
      { spend: 20000, conversions: 10, funnel: { purchases: 10 } },
      { margin_pct: 0.5, price_cents: 5000, aov_cents: 8000 },
    );
    expect(econ.revenue_per_order_cents).toBe(8000);
    expect(econ.revenue_per_order_source).toBe("product_basket_aov");
    expect(econ.breakeven_cpa_cents).toBe(4000);
  });

  it("cannot confirm profit when margin is unknown even if price is known", () => {
    const econ = computeEconomics(
      { spend: 20000, conversions: 10, funnel: { purchases: 10 } },
      { price_cents: 5000 },
    );
    expect(econ.breakeven_cpa_cents).toBeNull();
    expect(econ.profitable).toBeNull();
  });

  it("computes CPA from spend and conversions", () => {
    // spend is in cents (60000 = $600); $600 / 30 = $20 per result
    const econ = computeEconomics({ spend: 60000, conversions: 30, roas: 2 }, {});
    expect(econ.cpa_cents).toBe(2000);
  });
});

describe("computeSignificance", () => {
  it("is insufficient below the impression/click floors", () => {
    const sig = computeSignificance({ impressions: 200, clicks: 5 });
    expect(sig.sufficient).toBe(false);
    expect(sig.reasons.length).toBe(2);
  });

  it("is sufficient above the floors", () => {
    const sig = computeSignificance(recentWindow());
    expect(sig.sufficient).toBe(true);
  });
});

describe("summarizeTrend", () => {
  it("detects creative fatigue from rising frequency + decaying ROAS", () => {
    const t = summarizeTrend({ frequencyRecent: 3.2, frequencyPrior: 2.6, roasTrend: -25, daysDormant: 0 });
    expect(t.fatigue).toBe(true);
  });

  it("does not flag fatigue when frequency is low", () => {
    const t = summarizeTrend({ frequencyRecent: 1.5, frequencyPrior: 1.4, roasTrend: -30 });
    expect(t.fatigue).toBe(false);
  });

  it("flags dormancy", () => {
    expect(summarizeTrend({ daysDormant: 6 }).dormant).toBe(true);
  });
});

describe("detectSignals", () => {
  const benchmarks = { source: "default", bands: { ctr: 0.01, lpv_per_click: 0.8, atc_per_lpv: 0.1, checkout_per_atc: 0.5, purchase_per_checkout: 0.4 } };

  it("flags low_ctr when CTR is well below benchmark", () => {
    const win = recentWindow({ clicks: 200, impressions: 50000 }); // 0.4% CTR
    const stages = funnelStages(win);
    const signals = detectSignals({
      stages,
      bottleneck: detectBottleneck(stages, benchmarks.bands),
      economics: computeEconomics(win, {}),
      trend: summarizeTrend({}),
      benchmarks,
      significance: computeSignificance(win),
    });
    expect(signals).toContain("low_ctr");
  });

  it("flags high_ctr_downstream_leak when hook lands but a later stage leaks", () => {
    const win = recentWindow({ funnel: { landing_page_views: 600, add_to_carts: 10, initiate_checkouts: 4, purchases: 2 } });
    const stages = funnelStages(win);
    const signals = detectSignals({
      stages,
      bottleneck: detectBottleneck(stages, benchmarks.bands),
      economics: computeEconomics(win, {}),
      trend: summarizeTrend({}),
      benchmarks,
      significance: computeSignificance(win),
    });
    expect(signals).toContain("high_ctr_downstream_leak");
    expect(signals).toContain("leak_add_to_carts");
  });

  it("flags scale_candidate when profitable, significant, and trending up", () => {
    const win = recentWindow({ roas: 4 });
    const stages = funnelStages(win);
    const signals = detectSignals({
      stages,
      bottleneck: detectBottleneck(stages, benchmarks.bands),
      economics: computeEconomics(win, { margin_pct: 0.5 }), // breakeven 2.0, roas 4 → profitable
      trend: summarizeTrend({ roasTrend: 5 }),
      benchmarks,
      significance: computeSignificance(win),
    });
    expect(signals).toContain("profitable_stable");
    expect(signals).toContain("scale_candidate");
  });
});

describe("gatherFacts (integration)", () => {
  it("returns data_insufficient for a low-volume campaign", () => {
    const fresh = { last7Days: { impressions: 200, clicks: 5, funnel: {} }, lifetime: { impressions: 200, clicks: 5, funnel: {} } };
    const d = gatherFacts(fresh, {});
    expect(d.status).toBe("data_insufficient");
    expect(d.significance.sufficient).toBe(false);
  });

  it("returns a full ok diagnosis with funnel + signals for a real campaign", () => {
    const fresh = {
      last7Days: recentWindow(),
      lifetime: recentWindow({ impressions: 300000 }),
      adSetSummaries: [{ name: "AS1", spend: 300, conversions: 20, roas: 3 }],
      adSummaries: [{ name: "Ad1", ctr: 1.5, spend: 200 }],
      dailyTrend: { roasTrend: 2, frequencyRecent: 1.8, frequencyPrior: 1.7, daysDormant: 0 },
      campaignDetail: { effectiveStatus: "ACTIVE" },
    };
    const d = gatherFacts(fresh, { margin_pct: 0.5 });
    expect(d.status).toBe("ok");
    expect(d.funnel.stages.length).toBe(6);
    expect(Array.isArray(d.signals)).toBe(true);
    expect(d.economics.profitable).toBe(true);
  });

  it("returns no_data when Meta returns nothing", () => {
    expect(gatherFacts(null, {}).status).toBe("no_data");
    expect(gatherFacts({}, {}).status).toBe("no_data");
  });

  it("marks a non-delivering campaign as ended (retrospective)", () => {
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: { impressions: 0, clicks: 0, funnel: {} }, // ended → no recent delivery
      campaignDetail: { effectiveStatus: "PAUSED" },
      dailyTrend: {},
    };
    const d = gatherFacts(fresh, {});
    expect(d.status).toBe("ok"); // lifetime has plenty of data
    expect(d.campaign_state).toBe("ended");
  });

  it("marks an actively-delivering campaign as live", () => {
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: recentWindow(),
      campaignDetail: { effectiveStatus: "ACTIVE" },
      dailyTrend: {},
    };
    expect(gatherFacts(fresh, {}).campaign_state).toBe("live");
  });
});
