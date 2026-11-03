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
  buildMetricTrends,
  metricSnapshot,
  summarizeLearningState,
  buildTodaySnapshot,
  isLearningLimited,
  buildBenchmarkComparison,
  summarizeCreativePortfolio,
  buildCreativeTrajectory,
  isRecordableLearning,
  meetsLearningFloor,
  projectReadiness,
  learningPace,
  META_LEARNING_EVENTS_PER_WEEK,
} from "../gatherFacts";
import { OBJECTIVE_PROFILES } from "../objectiveProfiles";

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

  // `conversions` is purchases-then-LEADS-then-registrations (first non-zero),
  // so on the old `||` a measured 0 fell through and printed a lead count under
  // the word "Purchases".
  it("keeps a measured zero purchases at zero, even when leads did fire", () => {
    const stages = funnelStages(
      recentWindow({ conversions: 5, funnel: { landing_page_views: 600, add_to_carts: 0, initiate_checkouts: 0, purchases: 0 } }),
    );
    expect(stages.find((s) => s.key === "purchases").count).toBe(0);
  });

  it("still falls back to conversions for a window built before `funnel` existed", () => {
    const stages = funnelStages({ impressions: 50000, clicks: 750, conversions: 30 });
    expect(stages.find((s) => s.key === "purchases").count).toBe(30);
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

  it("seeds NO coarse defaults — a low-volume campaign with no sourced benchmark has no grounded bands", () => {
    const { source, bands } = resolveBenchmarks({ impressions: 100, clicks: 5, funnel: {} });
    expect(source).toBe("default");
    expect(bands.ctr).toBeUndefined();
    expect(Object.keys(bands).length).toBe(0); // nothing to detect a leak against → LLM judges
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

/**
 * ⚠️ A STAGE CAN OUTNUMBER THE ONE ABOVE IT. Live campaign 120253211154870310 reports 9,000 link
 * clicks and 9,087 landing page views over the same window, because Meta attributes a view to the
 * click that earned it and that click can sit in an earlier window. The rate is a legitimate 101%,
 * and quoting it to an owner reads as a broken report — so it is FLAGGED, never capped and never
 * hidden.
 */
describe("funnelStages over-100% rates", () => {
  const window = (linkClicks, lpv) => ({
    impressions: 103596, clicks: linkClicks, linkClicks,
    funnel: { landing_page_views: lpv, add_to_carts: 0, initiate_checkouts: 0, purchases: 0 },
  });

  it("flags a stage that outnumbers its inflow instead of capping it", () => {
    const stages = funnelStages(window(9000, 9087), OBJECTIVE_PROFILES.sales);
    const lpvStage = stages.find((x) => x.key === "landing_page_views");
    expect(lpvStage.more_than_inflow).toBe(true);
    // ⚠️ The real ratio survives — capping it would hide honest data.
    expect(lpvStage.rate).toBeCloseTo(1.0097, 3);
    expect(lpvStage.count).toBe(9087);
    expect(lpvStage.inflow).toBe(9000);
  });

  it("leaves a normal stage unflagged", () => {
    const stages = funnelStages(window(9000, 6300), OBJECTIVE_PROFILES.sales);
    const lpvStage = stages.find((x) => x.key === "landing_page_views");
    expect(lpvStage.more_than_inflow).toBeUndefined();
    expect(lpvStage.rate).toBeCloseTo(0.7, 3);
  });

  it("does not flag an exactly-equal stage", () => {
    // 100% arrival is remarkable but not contradictory, so it needs no explanation.
    const stages = funnelStages(window(9000, 9000), OBJECTIVE_PROFILES.sales);
    expect(stages.find((x) => x.key === "landing_page_views").more_than_inflow).toBeUndefined();
  });
});

/**
 * ⚠️ A CONVERSION RATE THAT DIVIDES VIEW-INCLUSIVE RESULTS BY CLICKS IS NOT A RATE. Verified live on
 * campaign 120241902917460310 (2026-09-21): Meta reported 314 purchases of which `7d_click=199` and
 * `1d_view=115`, against 8,854 link clicks. So 37% of the numerator never entered the denominator —
 * 3.55% reported vs 2.25% click-consistent, a 58% overstatement on the number that gets graded
 * against a benchmark band and decides whether a conversion leak is found at all.
 *
 * ⚠️ AND `results` STAYS THE REPORTED COUNT. It is what the owner's Ads Manager shows; a Blot number
 * that disagrees with Ads Manager costs trust in everything else on the page.
 */
describe("attribution split — clicked vs viewed-only", () => {
  // ⚠️ THE SALES FUNNEL STAGES PURCHASES PER CHECKOUT, not per click — objectiveProfiles decides
  // each stage's denominator, and an earlier version of this test assumed clicks and measured
  // 314/1055 instead. The headline conversion rate (results over CLICKS) is a separate number,
  // `cvr` on the snapshot, and it is the one the benchmark band grades.
  const live = (clicked = 199) => ({
    spend: 1241089, impressions: 592569, clicks: 8854, linkClicks: 8854,
    funnel: { purchases: 314, landing_page_views: 8366, add_to_carts: 1055, initiate_checkouts: 520 },
    funnelClicked: clicked == null ? null
      // When every result came from a click, so did every step above it — otherwise the fixture
      // itself creates a split and the "adds nothing" case cannot be tested.
      : clicked === 314
        ? { purchases: 314, landing_page_views: 8366, add_to_carts: 1055, initiate_checkouts: 520 }
        : { purchases: clicked, landing_page_views: 8366, add_to_carts: 730, initiate_checkouts: 330 },
  });

  it("reports both counts and both costs, and keeps the reported one as the headline", () => {
    const econ = computeEconomics(live(), { margin_pct: 0.5, price_cents: 5000 }, OBJECTIVE_PROFILES.sales);
    expect(econ.results).toBe(314);              // ⚠️ Ads Manager parity
    expect(econ.results_clicked).toBe(199);
    expect(econ.results_viewed_only).toBe(115);
    expect(econ.results_viewed_only_pct).toBe(37);
    expect(econ.cpa_cents).toBe(3953);           // $39.53 as reported
    expect(econ.result_cost_clicks_only_cents).toBe(6237); // $62.37 on clicks alone
    expect(econ.attribution_split_readable).toBe(true);
  });

  it("gives the HEADLINE conversion rate both halves on one basis", () => {
    // ⚠️ THIS is the rate the benchmark band grades: results over CLICKS. 314/8,854 = 3.55% reported,
    // 199/8,854 = 2.25% click-consistent.
    const snap = metricSnapshot(live(), OBJECTIVE_PROFILES.sales);
    expect(snap.results).toBe(314);
    expect(snap.results_clicked).toBe(199);
    const facts = { funnel: { cvr: null } };
    void facts;
    const bench = buildBenchmarkComparison(snap, OBJECTIVE_PROFILES.sales, {
      ranges: { cvr_pct: { low: 3, high: 6 } },
    });
    const cvr = bench.metrics.find((m) => m.key === "result_rate");
    // Graded on the honest rate, with the Ads-Manager-matching number kept beside it.
    expect(cvr.your_value).toBe(2.25);
    expect(cvr.as_reported_value).toBe(3.55);
    expect(cvr.basis).toBe("clicks_only");
    // ⚠️ THE CONSEQUENCE: 3.55% sits inside a 3-6% band and 2.25% is BELOW it. The inflated rate
    // hides the conversion problem entirely.
    expect(cvr.position).toBe("below");
    expect(buildBenchmarkComparison({ ...snap, results_clicked: undefined }, OBJECTIVE_PROFILES.sales, {
      ranges: { cvr_pct: { low: 3, high: 6 } },
    }).metrics.find((m) => m.key === "result_rate").position).toBe("in_range");
  });

  it("splits a funnel stage against its own inflow too", () => {
    const purchase = funnelStages(live(), OBJECTIVE_PROFILES.sales).find((x) => x.key === "purchases");
    expect(purchase.count_clicks_only).toBe(199);
    // 314/520 checkouts reported, 199/330 click-attributed checkouts.
    expect(purchase.rate).toBeCloseTo(314 / 520, 4);
    expect(purchase.rate_clicks_only).toBeCloseTo(199 / 330, 4);
  });

  it("localizes the leak on the click-consistent rate, and says which it used", () => {
    const stages = funnelStages(live(), OBJECTIVE_PROFILES.sales);
    // The sales funnel judges purchases as `purchase_per_checkout`, not a click rate.
    const found = detectBottleneck(stages, { purchase_per_checkout: 0.9 });
    expect(found).not.toBeNull();
    expect(found.stage).toBe("purchases");
    expect(found.observed_basis).toBe("clicks_only");
    expect(found.observed).toBeCloseTo(199 / 330, 4);
  });

  /**
   * ⚠️ NULL IS "CANNOT TELL", NEVER "NOBODY WHO CLICKED CONVERTED". An older row or an endpoint that
   * omits the window keys must leave every number exactly as it was, or the feature invents a
   * catastrophe on the campaigns it knows least about.
   */
  it("changes nothing when Meta reported no second basis", () => {
    const econ = computeEconomics(live(null), { margin_pct: 0.5, price_cents: 5000 }, OBJECTIVE_PROFILES.sales);
    expect(econ.results).toBe(314);
    expect(econ.cpa_cents).toBe(3953);
    expect("results_clicked" in econ).toBe(false);
    expect("result_cost_clicks_only_cents" in econ).toBe(false);

    const stages = funnelStages(live(null), OBJECTIVE_PROFILES.sales);
    const purchase = stages.find((x) => x.key === "purchases");
    expect("rate_clicks_only" in purchase).toBe(false);
    expect(purchase.rate).toBeCloseTo(314 / 520, 4);
    expect("results_clicked" in metricSnapshot(live(null), OBJECTIVE_PROFILES.sales)).toBe(false);
    // And the leak then grades on the only rate there is, saying so.
    expect(detectBottleneck(stages, { purchase_per_checkout: 0.9 }).observed_basis).toBe("as_reported");
  });

  it("adds nothing when every result came from a click", () => {
    // The live campaign's 121 leads were 100% click-attributed. Identical counts must not produce a
    // second figure, or the read reports a split that does not exist.
    const econ = computeEconomics(live(314), { margin_pct: 0.5, price_cents: 5000 }, OBJECTIVE_PROFILES.sales);
    expect(econ.results_clicked).toBe(314);
    expect(econ.results_viewed_only).toBe(0);
    expect(econ.results_viewed_only_pct).toBe(0);
    const purchase = funnelStages(live(314), OBJECTIVE_PROFILES.sales).find((x) => x.key === "purchases");
    expect("count_clicks_only" in purchase).toBe(false);
    expect("rate_clicks_only" in purchase).toBe(false);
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

  /**
   * ⚠️ A GOAL IS NOT A PROFIT LINE. Beating the goal Blot set says the campaign did what was
   * planned; whether the business made money needs a margin (or, on leads, the owner's close rate).
   */
  it("grades the goal separately and leaves profit unknown when margin is unknown", () => {
    const econ = computeEconomics(recentWindow({ roas: 2.5 }), { goal_roas: 2 });
    expect(econ.margin_known).toBe(false);
    expect(econ.beats_goal).toBe(true); // 2.5 >= the 2.0 goal
    expect(econ.profitable).toBeNull();
  });

  /**
   * ⚠️ AWARENESS IS PRICED PER 1,000 PEOPLE, AS ITS LABEL SAYS. It divided by people and rounded to
   * whole cents: $50 reaching 5,000 people read 1 cent under a "per 1,000" label.
   */
  it("prices an awareness campaign per 1,000 people reached", () => {
    const econ = computeEconomics({ spend: 5000, reach: 5000 }, { goal_cost_per_result_cents: 800 }, OBJECTIVE_PROFILES.awareness);
    expect(econ.result_cost_cents).toBe(1000);
    expect(econ.beats_goal).toBe(false);
  });

  it("never judges a lead's profit off the goal, and says whether it beat the goal", () => {
    // $70 a lead against a $50 goal, with no close rate from the owner.
    const econ = computeEconomics(
      { spend: 70000, conversions: 10, funnel: { leads: 10 } },
      { goal_cost_per_result_cents: 5000, expected_cost_per_result_cents: 7000, margin_pct: 0.75, price_cents: 5900 },
      OBJECTIVE_PROFILES.leads,
    );
    expect(econ.result_cost_cents).toBe(7000);
    expect(econ.beats_goal).toBe(false);
    expect(econ.profitable).toBeNull();
    expect(econ).toMatchObject({ goal_cost_per_result_cents: 5000, expected_cost_per_result_cents: 7000 });
    expect(econ).not.toHaveProperty("target_cpa_cents");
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

  it("defaults to unit price (not the shopify basket AOV) when there's no realized AOV", () => {
    // With no conversion value there's no realized ad-attributed AOV, so it falls
    // to product economics. The $80 basket AOV (shopify_basket proxy) is NOT used
    // for break-even — it keys on the $50 unit price: $50 × 50% = $25.
    const econ = computeEconomics(
      { spend: 20000, conversions: 10, funnel: { purchases: 10 } },
      { margin_pct: 0.5, price_cents: 5000, aov_cents: 8000, aov_source: "shopify_basket" },
    );
    expect(econ.revenue_per_order_cents).toBe(5000);
    expect(econ.revenue_per_order_source).toBe("product_price");
    expect(econ.breakeven_cpa_cents).toBe(2500);
  });

  it("cannot confirm profit when margin is unknown even if price is known", () => {
    const econ = computeEconomics(
      { spend: 20000, conversions: 10, funnel: { purchases: 10 } },
      { price_cents: 5000 },
    );
    expect(econ.breakeven_cpa_cents).toBeNull();
    expect(econ.profitable).toBeNull();
  });

  it("judges a LEAD campaign on a confirmed close rate (cost per lead → cost per customer)", () => {
    // $300 spend, 30 leads → $10 cost per lead. Product $200 at 50% margin = $100 gross
    // profit per sale. A 30% close rate → each lead is worth $30 of gross profit, so
    // break-even cost per lead is $30. $10 <= $30 → profitable, judged on the owner's close rate.
    const econ = computeEconomics(
      { spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } },
      { margin_pct: 0.5, price_cents: 20000, lead_close_rate: 0.3, close_rate_source: "owner_provided" },
      OBJECTIVE_PROFILES.leads,
    );
    expect(econ.revenue).toBe(false);
    expect(econ.cpa_cents).toBe(1000); // $10 per lead
    expect(econ.break_even_result_cost_cents).toBe(3000); // $30 break-even per lead
    expect(econ.close_rate).toBe(0.3);
    expect(econ.close_rate_source).toBe("owner_provided");
    expect(econ.profitable).toBe(true);
  });

  /**
   * ⚠️ `gross x close_rate` IS A CUSTOMER'S FIRST PERIOD, NOT THEIR VALUE. On a subscription that
   * understates the break-even by however long people stay, and Blot's own product is the example:
   * $59/mo at 75% margin with a quarter of trials converting breaks even at $11.06 a lead over one
   * month, against a plan that expected a lead to cost $61.70. The campaign reads as a disaster
   * while being fine. The owner's `retained_periods` answer is what fixes it.
   */
  it("counts how many periods a customer stays, once the owner has said", () => {
    const blot = { margin_pct: 0.75, price_cents: 5900, lead_close_rate: 0.25, close_rate_source: "owner_provided" };
    const window = { spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } };

    // Nothing said: one period, and it SAYS it assumed that rather than presenting $11.06 as truth.
    const onePeriod = computeEconomics(window, blot, OBJECTIVE_PROFILES.leads);
    expect(onePeriod.break_even_result_cost_cents).toBe(1106); // $59 x 75% x 25%
    expect(onePeriod.retained_periods).toBe(1);
    expect(onePeriod.retained_periods_source).toBe("assumed_one_period");

    // The owner answers six months, and the bar becomes 6x — now above the $10 cost per lead.
    const stayed = computeEconomics(window, { ...blot, retained_periods: 6 }, OBJECTIVE_PROFILES.leads);
    expect(stayed.break_even_result_cost_cents).toBe(6638); // $66.38
    expect(stayed.retained_periods).toBe(6);
    expect(stayed.retained_periods_source).toBe("owner_provided");
    expect(stayed.profitable).toBe(true);
  });

  it("prices a lead on the value per customer saved on the product, counted once", () => {
    // Owner call 2026-11-03: the product's saved value already is the whole stay.
    const blot = { margin_pct: 0.75, price_cents: 5900, customer_value_cents: 11800, retained_periods: 6, lead_close_rate: 0.25, close_rate_source: "saved_on_product" };
    const econ = computeEconomics({ spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } }, blot, OBJECTIVE_PROFILES.leads);
    expect(econ.break_even_result_cost_cents).toBe(2213); // $118 x 75% x 25%, not x 6
    expect(econ.retained_periods).toBe(1);
    expect(econ.retained_periods_source).toBe("saved_on_product");
    expect(econ.close_rate_source).toBe("saved_on_product");
  });

  it("leaves a one-off purchase exactly where it was", () => {
    // ⚠️ THE NO-REGRESSION CASE. A single purchase is one period and always will be, so defaulting
    // to 1 had to leave every existing number untouched: $200 at 50% margin, 30% closing = $30.
    const econ = computeEconomics(
      { spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } },
      { margin_pct: 0.5, price_cents: 20000, lead_close_rate: 0.3 },
      OBJECTIVE_PROFILES.leads,
    );
    expect(econ.break_even_result_cost_cents).toBe(3000);
    // A junk value is not trusted into the multiplication either.
    for (const bad of [0, -3, null, "six", NaN]) {
      const e = computeEconomics(
        { spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } },
        { margin_pct: 0.5, price_cents: 20000, lead_close_rate: 0.3, retained_periods: bad },
        OBJECTIVE_PROFILES.leads,
      );
      expect(e.break_even_result_cost_cents).toBe(3000);
      expect(e.retained_periods_source).toBe("assumed_one_period");
    }
  });

  it("leaves a LEAD campaign's profit null when no close rate is confirmed", () => {
    const econ = computeEconomics(
      { spend: 30000, impressions: 50000, clicks: 750, funnel: { leads: 30 } },
      { margin_pct: 0.5, price_cents: 20000 },
      OBJECTIVE_PROFILES.leads,
    );
    expect(econ.profitable).toBeNull();
    expect(econ.break_even_result_cost_cents).toBeNull();
    expect(econ.close_rate).toBeNull();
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

describe("buildMetricTrends", () => {
  // 14 days: prior week 1% CTR / 1.5 frequency, recent week 2% CTR / 2.5 frequency.
  const daily = Array.from({ length: 14 }, (_, i) => {
    const recent = i >= 7;
    return {
      date: `2026-06-${String(i + 1).padStart(2, "0")}`,
      impressions: 1000,
      clicks: recent ? 20 : 10,
      reach: recent ? 400 : 660,
      frequency: recent ? 2.5 : 1.5,
      spend: 5000, // cents
      value: 150, // dollars
      funnel: { purchases: recent ? 3 : 2 },
    };
  });

  it("compares the last 7 days to the prior 7 and labels the direction", () => {
    const t = buildMetricTrends(daily);
    expect(t.delivery.ctr_pct.recent_7d).toBeCloseTo(2, 1);
    expect(t.delivery.ctr_pct.prior_7d).toBeCloseTo(1, 1);
    expect(t.delivery.ctr_pct.direction).toBe("rising");
    expect(t.delivery.frequency.direction).toBe("rising"); // 2.5 vs 1.5
  });

  it("returns null when there aren't enough days", () => {
    expect(buildMetricTrends(daily.slice(0, 2))).toBeNull();
  });
});

describe("metricSnapshot", () => {
  it("builds an objective-aware compact snapshot", () => {
    const snap = metricSnapshot(
      { impressions: 1000, clicks: 20, reach: 400, frequency: 2.5, ctr: 2, cpm: 500, cpc: 250, spend: 5000, roas: 3, funnel: { purchases: 5 } },
    );
    expect(snap.results).toBe(5);
    expect(snap.result_cost_cents).toBe(1000); // 5000c / 5
    expect(snap.roas).toBe(3);
  });
});

describe("summarizeLearningState", () => {
  it("flags a young campaign as still learning", () => {
    const ls = summarizeLearningState({ campaign_age_days: 3, ad_sets_learning: 0 }, { funnel: { purchases: 2 } });
    expect(ls.is_learning).toBe(true);
  });

  it("clears learning for a mature campaign with volume", () => {
    const ls = summarizeLearningState({ campaign_age_days: 30, ad_sets_learning: 0 }, { funnel: { purchases: 80 } });
    expect(ls.is_learning).toBe(false);
  });
});

describe("buildTodaySnapshot", () => {
  it("flags the day as partial and computes pace vs the trailing daily average", () => {
    // $40 spent today so far against a $100/day trailing average → pace 0.4.
    const t = buildTodaySnapshot({ impressions: 800, clicks: 12, spend: 4000, ctr: 1.5, cpm: 500, frequency: 1.4, funnel: { purchases: 1 } }, 10000);
    expect(t.partial).toBe(true);
    expect(t.pace_vs_avg).toBeCloseTo(0.4, 2);
    expect(t.spend_cents).toBe(4000);
  });

  it("returns null when there is no delivery today", () => {
    expect(buildTodaySnapshot({ impressions: 0, spend: 0, funnel: {} }, 10000)).toBeNull();
    expect(buildTodaySnapshot(null, 10000)).toBeNull();
  });
});

describe("learning limited", () => {
  it("detects Meta's FAIL status as learning limited", () => {
    expect(isLearningLimited("FAIL")).toBe(true);
    expect(isLearningLimited("LEARNING_LIMITED")).toBe(true);
    expect(isLearningLimited("SUCCESS")).toBe(false);
    expect(isLearningLimited("LEARNING")).toBe(false);
    expect(isLearningLimited(null)).toBe(false);
  });

  it("surfaces learning_limited in the learning state", () => {
    const ls = summarizeLearningState({ campaign_age_days: 30, ad_sets_learning: 0, ad_sets_limited: 1 }, { funnel: { purchases: 40 } });
    expect(ls.learning_limited).toBe(true);
    expect(ls.ad_sets_limited).toBe(1);
    expect(ls.reason).toMatch(/LEARNING LIMITED/);
  });
});

describe("buildBenchmarkComparison", () => {
  const ib = {
    ai_generated: true,
    all_sources: ["WordStream (2025)"],
    ranges: {
      cpm_cents: { low: 450, mid: 700, high: 1020, confidence: "moderate" },
      ctr_pct: { low: 0.8, mid: 1.4, high: 2.1, confidence: "moderate" },
      cvr_pct: { low: 5.5, mid: 10, high: 16, confidence: "low" },
    },
  };

  it("places each metric against its range and carries the AI provenance", () => {
    const snap = metricSnapshot({ impressions: 1000, clicks: 60, spend: 7330, cpm: 7330, ctr: 6, funnel: { purchases: 10 } });
    const cmp = buildBenchmarkComparison(snap, undefined, ib);
    const cpm = cmp.metrics.find((m) => m.key === "cpm");
    expect(cpm.position).toBe("above"); // $73 CPM is way above the $4.50-$10.20 range
    expect(cpm.lower_is_better).toBe(true);
    const ctr = cmp.metrics.find((m) => m.key === "ctr");
    expect(ctr.position).toBe("above"); // 6% CTR beats the 0.8-2.1% range
    expect(cmp.ai_generated).toBe(true);
    expect(cmp.sources).toContain("WordStream (2025)");
  });

  it("returns null without ranges", () => {
    expect(buildBenchmarkComparison(metricSnapshot({ impressions: 100, clicks: 5, spend: 100, cpm: 1000 }), undefined, null)).toBeNull();
  });
});

describe("gatherFacts (integration)", () => {
  it("returns data_insufficient for a low-volume campaign", () => {
    const fresh = {
      last7Days: { impressions: 200, clicks: 5, funnel: {} },
      lifetime: { impressions: 200, clicks: 5, funnel: {} },
      campaignDetail: { objective: "OUTCOME_SALES" },
    };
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
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
    };
    const d = gatherFacts(fresh, { margin_pct: 0.5 });
    expect(d.status).toBe("ok");
    expect(d.funnel.stages.length).toBe(6);
    expect(Array.isArray(d.signals)).toBe(true);
    expect(d.economics.profitable).toBe(true);
  });

  it("gives each ad set its own segments, and keeps them out of the campaign's", () => {
    const row = (entity_type, entity_id, breakdown_type, breakdown_value, spend_cents, conversions) =>
      ({ entity_type, entity_id, breakdown_type, breakdown_value, spend_cents, impressions: 5000, conversions });
    const fresh = {
      last7Days: recentWindow(),
      lifetime: recentWindow({ impressions: 300000 }),
      adSetSummaries: [{ id: "AS_1", name: "AS1", spend: 300, conversions: 20 }, { id: "AS_2", name: "AS2", spend: 100, conversions: 2 }],
      adSummaries: [{ name: "Ad1", spend: 200 }],
      dailyTrend: {},
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      breakdowns: [
        row("campaign", undefined, "age", "18-24", 1000, 1),
        row("adset", "AS_1", "age", "18-24", 3000, 0),
        row("adset", "AS_1", "age", "25-34", 7000, 20),
        row("adset", "AS_1", "country", "US", 10000, 20),
      ],
    };
    const d = gatherFacts(fresh, {});
    const as1 = d.ad_sets.find((a) => a.id === "AS_1");
    expect(as1.segments.age.find((s) => s.value === "18-24")).toMatchObject({ spend_pct: 30, conversions: 0 });
    expect(as1.segments.country[0]).toMatchObject({ value: "US", spend_pct: 100 });
    expect(d.ad_sets.find((a) => a.id === "AS_2").segments).toBeNull();
    expect(d.segments.age).toEqual([expect.objectContaining({ value: "18-24", spend_pct: 100 })]);
  });

  it("returns no_data when Meta returns nothing", () => {
    expect(gatherFacts(null, {}).status).toBe("no_data");
    expect(gatherFacts({}, {}).status).toBe("no_data");
  });

  it("refuses to grade a campaign whose objective it cannot determine", () => {
    // The old behaviour was to assume ecom here, which on 2026-08-26 graded a live LEADS
    // campaign on purchases it could never have and reported 0 conversions against
    // Meta's 1 lead. Refusing is the whole point: there is no correct way to count a
    // result when we don't know what the result IS.
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: recentWindow(),
      campaignDetail: null, // the getCampaign throttle case
      dailyTrend: {},
    };
    const d = gatherFacts(fresh, {});
    expect(d.status).toBe("objective_unknown");
    expect(d.reason).toMatch(/optimi[sz]es for/i);
  });

  it("recovers the objective from the ad sets when the campaign node is unreadable", () => {
    // Same failed fetch, but the ad sets still say what they bid for — which is exactly
    // what was sitting unused in the fact sheet during the outage.
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: recentWindow(),
      campaignDetail: null,
      adSetSummaries: [{ name: "AS1", optimization: { goal: "Conversions", event_code: "LEAD", conversion_event: "Lead" } }],
      dailyTrend: {},
    };
    const d = gatherFacts(fresh, {});
    expect(d.status).not.toBe("objective_unknown");
    expect(d.objective_profile.key).toBe("leads");
    expect(d.objective_profile.objective_source).toBe("adset_event");
  });

  /** gatherFacts over N ad sets, each given either an attribution label or a full optimization patch. */
  const withWindows = (...windows) => gatherFacts({
    lifetime: recentWindow({ impressions: 300000 }),
    last7Days: recentWindow(),
    campaignDetail: null,
    adSetSummaries: windows.map((w, i) => ({
      name: `AS${i}`,
      optimization: {
        goal: "Conversions", event_code: "LEAD", conversion_event: "Lead",
        ...(typeof w === "string" ? { attribution_window: w } : w),
      },
    })),
    dailyTrend: {},
  }, {});

  /**
   * ⚠️ ATTRIBUTION IS PER AD SET, SO A CAMPAIGN DOES NOT ALWAYS HAVE ONE. This took the first ad set
   * that had a window and reported it as the campaign's, with no check that the others agreed — while
   * the conversion-event handling in the same function does exactly that check. Two ad sets on
   * different windows get summed into one campaign total across two bases, and the read would then
   * name a single window as if it described every number on the page.
   */
  it("refuses to name one attribution window when the ad sets disagree", () => {
    const agree = withWindows("7-day click, 1-day view", "7-day click, 1-day view").optimization;
    expect(agree.attribution_window).toBe("7-day click, 1-day view");
    expect(agree.attribution_windows_differ).toBeUndefined();

    const differ = withWindows("7-day click, 1-day view", "1-day click").optimization;
    // ⚠️ Null, not the first one. A campaign spanning two bases has no single window.
    expect(differ.attribution_window).toBeNull();
    expect(differ.attribution_windows_differ).toEqual(["7-day click, 1-day view", "1-day click"]);
  });

  /**
   * ⚠️ BLOT WRITES THIS SETTING ITSELF AND WAS THROWING IT AWAY. It pushes `attribution_spec` on every
   * ad set (default 7-day click + 1-day view) and reads it straight back from Meta — and
   * `formatAttributionWindow` flattened it to the string "7-day click, 1-day view", losing the one
   * fact code could branch on. Recovering it needs no extra API call.
   *
   * It is a fact about the CONFIGURATION, not a count: it says the ad set is set up to credit someone
   * who only saw the ad, which the owner can change. It does NOT say how many conversions were
   * view-through — that needs an attribution basis Meta's reference does not settle.
   */
  it("says whether the campaign is set up to credit people who never clicked", () => {
    const views = withWindows({ attribution_window: "7-day click, 1-day view", attribution_credits_views: true });
    expect(views.optimization.attribution_credits_views).toBe(true);

    const clicksOnly = withWindows({ attribution_window: "7-day click", attribution_credits_views: false });
    expect(clicksOnly.optimization.attribution_credits_views).toBe(false);

    // ⚠️ ANY ad set crediting views means the campaign's totals do.
    const mixed = withWindows(
      { attribution_window: "7-day click", attribution_credits_views: false },
      { attribution_window: "7-day click, 1-day view", attribution_credits_views: true },
    );
    expect(mixed.optimization.attribution_credits_views).toBe(true);
    expect(mixed.optimization.attribution_window).toBeNull(); // and it spans two rules

    // ⚠️ Null is "cannot tell", never "click-only" — Meta reported no spec at all.
    expect(withWindows({ attribution_window: null }).optimization.attribution_credits_views).toBeNull();
  });

  it("recovers the objective from Blot's own plan as the last resort", () => {
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: recentWindow(),
      campaignDetail: null,
      dailyTrend: {},
    };
    const d = gatherFacts(fresh, { plan_objective: "LEADS" });
    expect(d.objective_profile.key).toBe("leads");
    expect(d.objective_profile.objective_source).toBe("blot_plan");
  });

  it("marks a non-delivering campaign as ended (retrospective)", () => {
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: { impressions: 0, clicks: 0, funnel: {} }, // ended → no recent delivery
      campaignDetail: { effectiveStatus: "PAUSED", objective: "OUTCOME_SALES" },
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
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      dailyTrend: {},
    };
    expect(gatherFacts(fresh, {}).campaign_state).toBe("live");
  });

  it("marks an ACTIVE campaign with no recent delivery as dormant", () => {
    const fresh = {
      lifetime: recentWindow({ impressions: 300000 }),
      last7Days: null, // no spend in the last 7 days
      today: null,
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES" },
      dailyTrend: { daysDormant: 228, lastSpendDate: "2025-11-06" },
    };
    const d = gatherFacts(fresh, {});
    expect(d.campaign_state).toBe("dormant");
    expect(d.recency.delivering_now).toBe(false);
    expect(d.recency.days_since_last_delivery).toBe(228);
  });
});

describe("summarizeCreativePortfolio", () => {
  it("returns null when nothing is delivering", () => {
    expect(summarizeCreativePortfolio([])).toBe(null);
    expect(summarizeCreativePortfolio([{ ref: "ad:0", impressions: 0 }])).toBe(null);
  });

  it("reports bench freshness: active count, newest/oldest dates, fatiguing ads", () => {
    const ads = [
      { ref: "ad:0", name: "Automation", impressions: 5000, frequency: 1.8, createdTime: "2026-06-01T00:00:00+0000" },
      { ref: "ad:1", name: "Pain point", impressions: 4000, frequency: 4.2, createdTime: "2026-05-01T00:00:00+0000" },
      { ref: "ad:2", name: "No delivery", impressions: 0, frequency: 0, createdTime: "2026-07-01T00:00:00+0000" },
    ];
    const p = summarizeCreativePortfolio(ads);
    expect(p.active_ad_count).toBe(2); // ad:2 dropped (no impressions)
    expect(p.newest_creative_date).toBe("2026-06-01T00:00:00+0000");
    expect(p.oldest_creative_date).toBe("2026-05-01T00:00:00+0000");
    // Only the ad above the cold-audience frequency threshold is flagged.
    expect(p.fatiguing_ads).toHaveLength(1);
    expect(p.fatiguing_ads[0].ref).toBe("ad:1");
  });
});

describe("the product-learning record gate", () => {
  const SALES = OBJECTIVE_PROFILES.sales;      // conversion objective → needs results
  const AWARENESS = OBJECTIVE_PROFILES.awareness; // shallow, upper-funnel
  const TRAFFIC = OBJECTIVE_PROFILES.traffic;   // has clicks, not a conversion objective

  describe("isRecordableLearning (live pre-filter, window significance)", () => {
    it("conversion objective needs BOTH delivery and enough results", () => {
      expect(isRecordableLearning({ sufficient: true, conversions_sufficient: true }, SALES)).toBe(true);
      expect(isRecordableLearning({ sufficient: true, conversions_sufficient: false }, SALES)).toBe(false);
      expect(isRecordableLearning({ sufficient: false, conversions_sufficient: true }, SALES)).toBe(false);
    });
    it("upper-funnel objective rides the delivery floor (no result requirement)", () => {
      expect(isRecordableLearning({ sufficient: true, conversions_sufficient: false }, AWARENESS)).toBe(true);
      expect(isRecordableLearning({ sufficient: false }, AWARENESS)).toBe(false);
    });
  });

  describe("meetsLearningFloor (authoritative, aggregated actuals)", () => {
    const ok = { impressions: 500, clicks: 20, result_count: 10, days_with_data: 3 };
    it("records a conversion objective only at the full floor", () => {
      expect(meetsLearningFloor(ok, SALES)).toBe(true);
      expect(meetsLearningFloor({ ...ok, result_count: 9 }, SALES)).toBe(false); // <10 results = noise
      expect(meetsLearningFloor({ ...ok, days_with_data: 2 }, SALES)).toBe(false); // one-day blip
      expect(meetsLearningFloor({ ...ok, impressions: 400 }, SALES)).toBe(false); // barely delivered
      expect(meetsLearningFloor({ ...ok, clicks: 10 }, SALES)).toBe(false); // no click volume
    });
    it("awareness records on delivery alone — no clicks or results required", () => {
      expect(meetsLearningFloor({ impressions: 500, clicks: 0, result_count: 0, days_with_data: 3 }, AWARENESS)).toBe(true);
      expect(meetsLearningFloor({ impressions: 400, days_with_data: 3 }, AWARENESS)).toBe(false);
    });
    it("traffic needs clicks but not a result count", () => {
      expect(meetsLearningFloor({ impressions: 500, clicks: 20, result_count: 0, days_with_data: 3 }, TRAFFIC)).toBe(true);
      expect(meetsLearningFloor({ impressions: 500, clicks: 10, result_count: 0, days_with_data: 3 }, TRAFFIC)).toBe(false);
    });
  });
});

describe("buildCreativeTrajectory", () => {
  const LEADS = OBJECTIVE_PROFILES.leads; // revenue:false → the cpa (cost) arc

  // One day of an ad's series, shaped like toDailySeries output.
  const day = (date, { impressions, reach, linkClicks, leads, spend }) => ({
    date,
    impressions,
    clicks: linkClicks,
    linkClicks,
    reach,
    frequency: reach ? impressions / reach : 0,
    spend, // cents
    value: 0,
    funnel: { leads, landing_page_views: 0, purchases: 0, add_to_carts: 0, initiate_checkouts: 0, engagement: 0, video_views: 0, installs: 0, messaging: 0 },
  });

  // Three weeks of a fatiguing creative: CTR sliding, cost rising, frequency climbing.
  function fatiguingSeries() {
    const rows = [];
    const weeks = [
      { start: 1, linkClicks: 50, leads: 5, reach: 900 }, // Jul 1-7:  CTR 5.0%, cpa $4,  freq 1.11
      { start: 8, linkClicks: 30, leads: 3, reach: 500 }, // Jul 8-14: CTR 3.0%, cpa $6.67, freq 2.0
      { start: 15, linkClicks: 15, leads: 1, reach: 300 }, // Jul15-21: CTR 1.5%, cpa $20,  freq 3.33
    ];
    for (const w of weeks) {
      for (let i = 0; i < 7; i++) {
        const d = String(w.start + i).padStart(2, "0");
        rows.push(day(`2026-07-${d}`, { impressions: 1000, reach: w.reach, linkClicks: w.linkClicks, leads: w.leads, spend: 2000 }));
      }
    }
    return rows;
  }

  it("returns null when there is no per-ad daily data", () => {
    expect(buildCreativeTrajectory([{ ref: "ad:0", id: "A" }], {}, LEADS)).toBe(null);
    expect(buildCreativeTrajectory([], { A: fatiguingSeries() }, LEADS)).toBe(null);
  });

  it("emits each creative's week-over-week arc, oldest → newest", () => {
    const ads = [{ ref: "ad:0", id: "A", name: "Pain point", format: "Video" }];
    const traj = buildCreativeTrajectory(ads, { A: fatiguingSeries() }, LEADS);
    expect(traj).toHaveLength(1);
    const t = traj[0];
    expect(t.ref).toBe("ad:0");
    expect(t.name).toBe("Pain point");
    expect(t.metric).toBe("cpa");
    expect(t.weeks).toHaveLength(3);

    // The arc the analyzer reads: CTR sliding, cost rising, frequency climbing.
    expect(t.weeks.map((w) => w.ctr_pct)).toEqual([5, 3, 1.5]);
    expect(t.weeks.map((w) => w.cpa)).toEqual([4, 6.67, 20]);
    expect(t.weeks.map((w) => w.frequency)).toEqual([1.11, 2, 3.33]);
  });

  it("marks only the freshest week as settling (attribution still landing)", () => {
    const traj = buildCreativeTrajectory([{ ref: "ad:0", id: "A" }], { A: fatiguingSeries() }, LEADS);
    expect(traj[0].weeks.map((w) => w.settling)).toEqual([false, false, true]);
  });

  it("drops an ad with too little delivery to read an arc", () => {
    // Only 5 spend-days (< a week) and one weekly bucket — no arc, so it's skipped.
    const short = fatiguingSeries().slice(0, 5);
    expect(buildCreativeTrajectory([{ ref: "ad:0", id: "A" }], { A: short }, LEADS)).toBe(null);
  });

  it("keeps only the ads that have a readable arc", () => {
    const ads = [
      { ref: "ad:0", id: "A", name: "Has arc" },
      { ref: "ad:1", id: "B", name: "Too new" },
    ];
    const traj = buildCreativeTrajectory(ads, { A: fatiguingSeries(), B: fatiguingSeries().slice(0, 4) }, LEADS);
    expect(traj).toHaveLength(1);
    expect(traj[0].ref).toBe("ad:0");
  });
});

describe("learningPace", () => {
  // The whole point of the block: the SAME campaign shape reads completely
  // differently at $25/day and $600/day, and until this existed the sheet had no
  // way to say so. These two cases are the two regimes.
  it("reports a sub-bar pace as a multiple, not as a countdown", () => {
    // ~0.5 results/day — a $25/day campaign at a ~$50 CPA.
    const pace = learningPace(7, 14);
    expect(pace.results_per_week_at_pace).toBe(3.5);
    expect(pace.bar_per_week).toBe(META_LEARNING_EVENTS_PER_WEEK);
    expect(pace.pct_of_bar).toBe(7);
    // 50 / 3.5 — "this needs about 14x the delivery", never "N days to go", because
    // a rolling weekly rate below the bar is never reached by waiting.
    expect(pace.delivery_multiple_to_bar).toBe(14.3);
  });

  it("reports a pace over the bar", () => {
    const pace = learningPace(86, 7); // ~$600/day
    expect(pace.pct_of_bar).toBe(172);
    expect(pace.delivery_multiple_to_bar).toBe(0.6);
  });

  it("carries the denominator so a two-day pace reads as a guess", () => {
    expect(learningPace(4, 2).days_of_delivery).toBe(2);
  });

  it("refuses a multiple when nothing is accruing", () => {
    // Dividing by a zero pace would produce a confident wrong answer; null is the
    // same honesty rule projectReadiness follows for days_to_go.
    expect(learningPace(0, 10).delivery_multiple_to_bar).toBeNull();
    expect(learningPace(0, 10).pct_of_bar).toBe(0);
  });

  it("returns null with no delivery behind it", () => {
    expect(learningPace(5, 0)).toBeNull();
    expect(learningPace(5, null)).toBeNull();
  });
});

describe("learning_pace on the fact sheet", () => {
  it("rides at campaign level and on every ad set, beside the budget that caused it", () => {
    const fresh = {
      last7Days: recentWindow(),
      lifetime: recentWindow({ impressions: 300000 }),
      adSetSummaries: [
        { name: "Broad", spend: 30000, conversions: 20, roas: 3, dailyBudget: 6000 },
        { name: "Interests", spend: 20000, conversions: 4, roas: 1, dailyBudget: 2500 },
      ],
      adSummaries: [{ name: "Ad1", ctr: 1.5, spend: 200 }],
      dailyTrend: { roasTrend: 2, frequencyRecent: 1.8, frequencyPrior: 1.7, daysDormant: 0, daysWithSpend: 14 },
      campaignDetail: { effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES", dailyBudget: 8500 },
    };
    const facts = gatherFacts(fresh, { margin_pct: 0.5, price_cents: 5000 });
    // The campaign-level pace lives INSIDE the readiness block the method consults,
    // not as a loose sibling — "can Meta optimize this" sits beside "can I read it yet".
    expect(facts.learning_pace).toBeUndefined();
    expect(facts.significance.projection.optimization.bar_per_week).toBe(META_LEARNING_EVENTS_PER_WEEK);
    for (const as of facts.ad_sets) {
      expect(as.learning_pace).toBeTruthy();
      // The budget the pace is a consequence of must be readable right beside it,
      // or the model can see the shortfall and not what caused it.
      expect(as.dailyBudget).toBeGreaterThan(0);
    }
    // Learning is an AD-SET mechanic: the split must be visible per ad set, not
    // only as a campaign roll-up that hides two starved halves.
    expect(facts.ad_sets[0].learning_pace.pct_of_bar)
      .toBeGreaterThan(facts.ad_sets[1].learning_pace.pct_of_bar);
  });
});

describe("projectReadiness.optimization", () => {
  // The live miss this exists for: a $25/day campaign passed BOTH readability floors
  // (gaps: [], readable: true) so the method's trust step said "yes" and never saw that
  // neither ad set could ever exit learning. Readable and optimizable are not the same
  // question, and the second one has no date.
  it("reports a starved campaign as unoptimizable even when fully readable", () => {
    const sig = { impressions: 40000, clicks: 700, conversions: 30, sufficient: true, conversions_sufficient: true };
    const p = projectReadiness(sig, 28);
    expect(p.gaps).toEqual([]);
    expect(p.delivery.readable).toBe(true);
    expect(p.economics.readable).toBe(true);
    // ...and yet: 30 results over 28 days is 7.5/week, 15% of the bar.
    expect(p.optimization.pct_of_bar).toBe(15);
    expect(p.optimization.delivery_multiple_to_bar).toBe(6.7);
    // No date, on purpose — a rolling-rate shortfall is a standing state, not a wait.
    expect(p.optimization).not.toHaveProperty("days_to_go");
  });

  it("reports a well-fed campaign as past the bar", () => {
    const sig = { impressions: 90000, clicks: 2000, conversions: 86, sufficient: true, conversions_sufficient: true };
    expect(projectReadiness(sig, 7).optimization.pct_of_bar).toBe(172);
  });
});
