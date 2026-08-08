/**
 * Synthetic LIVE campaign — a dev/test specimen for the analyzer. It flows through
 * the REAL pipeline (gatherFacts → reason → persist); only the live-Meta inputs are
 * faked. Gated by a sentinel campaign id AND the ENABLE_SYNTHETIC_CAMPAIGNS env flag,
 * so it can never touch a real campaign or run in production by accident.
 *
 * The specimen is an ecom (SALES) campaign with deliberate, teachable signal so we can
 * judge the per-ad worklist:
 *   - UGC Unboxing  → clear WINNER (high CTR, strong funnel, best ROAS) — scale.
 *   - Studio Hero   → LANDING/OFFER LEAK (good clicks, but add-to-cart craters) — fix.
 *   - Founder Story → WEAK HOOK (click rate well below benchmark) — refresh/kill.
 *   - Flash Sale    → THIN (launched 4 days ago, too few conversions) — too early.
 *   - Bestsellers   → MEDIOCRE (in-range everything, ok ROAS) — leave it.
 */

export const SYNTHETIC_CAMPAIGN_ID = "synthetic_live_demo_001";
export function isSyntheticCampaignId(id) {
  return typeof id === "string" && id.startsWith("synthetic_");
}
export function syntheticEnabled() {
  return process.env.ENABLE_SYNTHETIC_CAMPAIGNS === "1";
}

const DAYS = 28;
const DAY_MS = 86400000;

// Real landing pages the leaky ads point at, so the analyzer's LP audit can scrape and SEE real
// pages on Reanalyze. Defaults are on-theme; override either to dogfood against your own store.
//
// Two URLs across three leaking ads, on purpose — that's the shape the multi-destination audit
// exists for, and it exercises both halves in one Reanalyze:
//   Studio Hero + UGC Unboxing → the SAME product page (the audit must dedupe them to one scrape)
//   Bestsellers Carousel       → a COLLECTION page (a second distinct destination to audit)
const SYNTHETIC_LANDING_URL =
  process.env.SYNTHETIC_LANDING_URL || "https://glowrecipe.com/products/watermelon-glow-niacinamide-dew-drops";
const SYNTHETIC_LANDING_URL_2 =
  process.env.SYNTHETIC_LANDING_URL_2 || "https://glowrecipe.com/collections/best-sellers";

// Per-active-day shape for one ad. Rates are fractions of the prior funnel stage.
const ADS = [
  {
    name: "UGC Unboxing", adset: 0, format: "Video", headline: "I can't believe the difference",
    body: "Real results in 14 days, no filter", cta: "Shop Now",
    quality: "above_average", engagement: "above_average", conversion: "above_average",
    impr: 1500, ctr: 0.028, lpv: 0.82, atc: 0.14, checkout: 0.62, purchase: 0.72, aov: 62, cpm: 21,
    activeFrom: 0, ctrTrend: -0.08, // mild fatigue over the run
    landingUrl: SYNTHETIC_LANDING_URL, // same page as Studio Hero — the audit must dedupe, not rescrape
  },
  {
    name: "Studio Hero Shot", adset: 0, format: "Image", headline: "Meet the bestseller",
    body: "The serum everyone's talking about", cta: "Shop Now",
    quality: "average", engagement: "above_average", conversion: "below_average_35",
    impr: 1300, ctr: 0.026, lpv: 0.80, atc: 0.045, checkout: 0.60, purchase: 0.70, aov: 58, cpm: 24,
    activeFrom: 0, ctrTrend: 0,
    landingUrl: SYNTHETIC_LANDING_URL, // the add-to-cart leak — give the LP audit a real page to read
  },
  {
    name: "Founder Story", adset: 1, format: "Video", headline: "Why I started this brand",
    body: "A note from our founder", cta: "Learn More",
    quality: "average", engagement: "average", conversion: "average",
    impr: 1100, ctr: 0.0075, lpv: 0.80, atc: 0.14, checkout: 0.60, purchase: 0.70, aov: 57, cpm: 20,
    activeFrom: 0, ctrTrend: 0,
  },
  {
    name: "Flash Sale 20% Off", adset: 1, format: "Image", headline: "48 hours only: 20% off",
    body: "Our biggest sale of the season", cta: "Shop Now",
    quality: "average", engagement: "average", conversion: "average",
    impr: 220, ctr: 0.02, lpv: 0.80, atc: 0.12, checkout: 0.60, purchase: 0.70, aov: 56, cpm: 23,
    activeFrom: DAYS - 4, ctrTrend: 0, // launched 4 days ago — thin
  },
  {
    name: "Bestsellers Carousel", adset: 1, format: "Carousel", headline: "Shop the top 5",
    body: "Our most-loved products", cta: "Shop Now",
    quality: "average", engagement: "average", conversion: "average",
    impr: 900, ctr: 0.015, lpv: 0.80, atc: 0.11, checkout: 0.60, purchase: 0.68, aov: 56, cpm: 23,
    activeFrom: 0, ctrTrend: 0,
    landingUrl: SYNTHETIC_LANDING_URL_2, // a SECOND distinct destination — the multi-page audit
  },
];

const AD_SETS = [
  { name: "Broad Advantage+ 18-65", dailyBudget: 6000, placements: "advantage_plus_automatic" },
  { name: "Skincare Interest Stack", dailyBudget: 5000, placements: "manual" },
];

const round = (n) => Math.round(n);
// Deterministic per-day wobble (no RNG) so daily numbers look real but reproduce exactly.
const wobble = (i) => 1 + 0.12 * Math.sin(i * 1.7) + 0.06 * Math.cos(i * 0.5);

// Build one ad's per-day rows + its rolled-up totals over the run.
function buildAdDays(spec, dates) {
  const rows = [];
  for (let i = 0; i < DAYS; i++) {
    if (i < spec.activeFrom) { rows.push(null); continue; }
    const w = wobble(i);
    const cpmRise = 1 + 0.15 * (i / DAYS); // inventory gets pricier as the audience saturates
    const ctrFactor = 1 + spec.ctrTrend * (i / DAYS);
    const impressions = round(spec.impr * w);
    const linkClicks = round(impressions * spec.ctr * ctrFactor);
    const clicks = round(linkClicks * 1.12); // some non-link clicks (reactions, expands)
    const lpv = round(linkClicks * spec.lpv);
    const atc = round(lpv * spec.atc);
    const checkout = round(atc * spec.checkout);
    const purchases = round(checkout * spec.purchase);
    const spendCents = round((spec.cpm * cpmRise * impressions) / 1000 * 100);
    const value = purchases * spec.aov; // dollars
    rows.push({ date: dates[i], impressions, clicks, linkClicks, lpv, atc, checkout, purchases, spendCents, value });
  }
  const live = rows.filter(Boolean);
  const sum = (k) => live.reduce((s, r) => s + r[k], 0);
  const totals = {
    impressions: sum("impressions"), clicks: sum("clicks"), linkClicks: sum("linkClicks"),
    lpv: sum("lpv"), atc: sum("atc"), checkout: sum("checkout"), purchases: sum("purchases"),
    spendCents: sum("spendCents"), value: sum("value"),
  };
  return { rows, totals };
}

const pctRate = (num, den) => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

// entityFunnel-shaped object (matches fetchFreshData.entityFunnel output).
function entityFunnel(t) {
  return {
    impressions: t.impressions, clicks: t.clicks, link_clicks: t.linkClicks,
    landing_page_views: t.lpv, add_to_carts: t.atc, initiate_checkouts: t.checkout,
    purchases: t.purchases, leads: 0,
    link_ctr_pct: pctRate(t.linkClicks, t.impressions),
    lpv_rate_pct: pctRate(t.lpv, t.linkClicks),
  };
}

// summarizeInsights-shaped snapshot from rolled-up totals over some set of rows.
function snapshot(t, dateStart, dateStop) {
  const spendDollars = t.spendCents / 100;
  return {
    dateStart, dateStop,
    spend: t.spendCents, impressions: t.impressions, reach: round(t.impressions / 2.3),
    clicks: t.clicks, linkClicks: t.linkClicks,
    conversions: t.purchases, conversionValue: t.value,
    roas: spendDollars > 0 ? Math.round((t.value / spendDollars) * 100) / 100 : null,
    ctr: t.impressions > 0 ? Math.round((t.clicks / t.impressions) * 10000) / 100 : 0,
    cpc: t.clicks > 0 ? Math.round((spendDollars / t.clicks) * 100) / 100 : 0,
    cpm: t.impressions > 0 ? Math.round((spendDollars / t.impressions) * 100000) : 0, // cents (matches transformInsightsData)
    frequency: 2.3,
    funnel: { landing_page_views: t.lpv, add_to_carts: t.atc, initiate_checkouts: t.checkout, purchases: t.purchases, leads: 0 },
  };
}

const addTotals = (a, b) => ({
  impressions: a.impressions + b.impressions, clicks: a.clicks + b.clicks, linkClicks: a.linkClicks + b.linkClicks,
  lpv: a.lpv + b.lpv, atc: a.atc + b.atc, checkout: a.checkout + b.checkout, purchases: a.purchases + b.purchases,
  spendCents: a.spendCents + b.spendCents, value: a.value + b.value,
});
const ZERO = { impressions: 0, clicks: 0, linkClicks: 0, lpv: 0, atc: 0, checkout: 0, purchases: 0, spendCents: 0, value: 0 };

export function buildSyntheticFresh() {
  const base = Date.now() - (DAYS - 1) * DAY_MS;
  const dates = Array.from({ length: DAYS }, (_, i) => new Date(base + i * DAY_MS).toISOString().slice(0, 10));

  const built = ADS.map((spec) => ({ spec, ...buildAdDays(spec, dates) }));

  // Campaign daily rows = sum across ads per day (the shape gatherFacts' daily series needs).
  const daily = dates.map((date, i) => {
    let d = { ...ZERO };
    for (const a of built) if (a.rows[i]) d = addTotals(d, a.rows[i]);
    return {
      date, impressions: d.impressions, clicks: d.clicks, linkClicks: d.linkClicks,
      reach: round(d.impressions / 1.15), frequency: 1.15, spend: d.spendCents, value: d.value,
      funnel: { landing_page_views: d.lpv, add_to_carts: d.atc, initiate_checkouts: d.checkout, purchases: d.purchases, leads: 0 },
    };
  });

  const campaignTotals = built.reduce((s, a) => addTotals(s, a.totals), { ...ZERO });
  const last7 = built.reduce((s, a) => addTotals(s, a.rows.slice(-7).filter(Boolean).reduce((x, r) => addTotals(x, r), { ...ZERO })), { ...ZERO });

  const lifetime = snapshot(campaignTotals, dates[0], dates[DAYS - 1]);
  const current = lifetime; // analyze on the full window
  const last7Days = snapshot(last7, dates[DAYS - 7], dates[DAYS - 1]);
  // Today so far — a small partial day (in-progress), well below a full day.
  const today = snapshot(
    { impressions: 380, clicks: 11, linkClicks: 10, lpv: 8, atc: 1, checkout: 1, purchases: 1, spendCents: 980, value: 62 },
    dates[DAYS - 1], dates[DAYS - 1],
  );

  const adSummaries = built.map((a) => {
    const t = a.totals;
    const spendDollars = t.spendCents / 100;
    return {
      id: `synthad_${a.spec.name.replace(/\s+/g, "_").toLowerCase()}`,
      name: a.spec.name, adsetName: AD_SETS[a.spec.adset].name, effectiveStatus: "ACTIVE",
      format: a.spec.format, headline: a.spec.headline, body: a.spec.body, cta: a.spec.cta, imageUrl: null,
      linkUrl: a.spec.landingUrl || null,
      spend: t.spendCents, impressions: t.impressions, reach: round(t.impressions / 2.3),
      frequency: 2.3, clicks: t.clicks,
      ctr: t.impressions > 0 ? Math.round((t.clicks / t.impressions) * 10000) / 100 : 0,
      cpm: t.impressions > 0 ? Math.round((spendDollars / t.impressions) * 100000) : 0, // cents (matches transformInsightsData)
      conversions: t.purchases, costPerResult: t.purchases > 0 ? round(t.spendCents / t.purchases) : 0,
      roas: spendDollars > 0 ? Math.round((t.value / spendDollars) * 100) / 100 : 0,
      qualityRanking: a.spec.quality, engagementRanking: a.spec.engagement, conversionRanking: a.spec.conversion,
      funnel: entityFunnel(t),
      video: a.spec.format === "Video"
        ? { three_sec_views: round(t.impressions * 0.3), thru_plays: round(t.impressions * 0.08), hook_rate_pct: 30, hold_rate_pct: 8 }
        : null,
    };
  });

  const adSetSummaries = AD_SETS.map((as, idx) => {
    const t = built.filter((a) => a.spec.adset === idx).reduce((s, a) => addTotals(s, a.totals), { ...ZERO });
    const spendDollars = t.spendCents / 100;
    return {
      id: `synthadset_${idx}`, name: as.name, effectiveStatus: "ACTIVE",
      isLearning: false, learningStatus: "SUCCESS",
      dailyBudget: as.dailyBudget, lifetimeBudget: 0, targeting: null,
      placements: { mode: as.placements, platforms: null, positions: null },
      attribution_window: "7-day click, 1-day view",
      optimization: { goal: "Conversions", conversion_event: "Purchase", destination: null, attribution_window: "7-day click, 1-day view", has_pixel: true },
      spend: t.spendCents, impressions: t.impressions, reach: round(t.impressions / 2.3),
      frequency: 2.3, clicks: t.clicks, conversions: t.purchases,
      costPerResult: t.purchases > 0 ? round(t.spendCents / t.purchases) : 0,
      ctr: t.impressions > 0 ? Math.round((t.clicks / t.impressions) * 10000) / 100 : 0,
      cpm: t.impressions > 0 ? Math.round((spendDollars / t.impressions) * 100000) : 0, // cents (matches transformInsightsData)
      roas: spendDollars > 0 ? Math.round((t.value / spendDollars) * 100) / 100 : 0,
      funnel: entityFunnel(t),
    };
  });

  const campaignDetail = {
    effectiveStatus: "ACTIVE", objective: "OUTCOME_SALES",
    dailyBudget: 11000, lifetimeBudget: 0, budgetRemaining: 0,
    spendCap: null, spendCapReached: false, lifetimeSpend: campaignTotals.spendCents,
    bidStrategy: "LOWEST_COST_WITHOUT_CAP",
    optimization: null, // ABO — the event lives on each ad set
    startTime: new Date(base).toISOString(), endTime: null,
    hasIssues: false, issuesInfo: [],
    activityRatio: { campaignAgeDays: DAYS, estimatedDaysActive: DAYS, pct: 100 },
  };

  const accountStatus = {
    id: "act_synthetic", name: "Synthetic Dogfood Account", accountStatus: 1, currency: "USD",
    spendCap: null, amountSpent: campaignTotals.spendCents, balance: 0,
    isSpendLimitReached: false, canDeliver: true, deliveryIssue: null, disableReason: null,
  };

  return {
    lifetime, last7Days, today, current, window: "maximum",
    campaignDetail, accountStatus, adSetSummaries, adSummaries,
    dailyTrend: { daily, daysWithSpend: DAYS, periodDays: DAYS },
    breakdowns: syntheticBreakdownRows(campaignTotals),
  };
}

// Placement / age / gender breakdown rows (campaign_metrics_breakdowns shape), with a
// clear age signal: older buyers cheaper, 18-24 expensive — a segment story to read.
function syntheticBreakdownRows(t) {
  const seg = (breakdown_type, breakdown_value, share, cpaMult, placement_category = null) => ({
    breakdown_type, breakdown_value, placement_category,
    spend_cents: round(t.spendCents * share), impressions: round(t.impressions * share),
    conversions: round(t.purchases * share * (1 / cpaMult)),
    conversion_value: round(t.value * share * (1 / cpaMult)),
  });
  return [
    seg("age", "25-34", 0.18, 1.1), seg("age", "35-44", 0.22, 1.0), seg("age", "45-54", 0.26, 0.85),
    seg("age", "55-64", 0.2, 0.8), seg("age", "18-24", 0.08, 2.0), seg("age", "65+", 0.06, 1.0),
    seg("gender", "female", 0.64, 0.9), seg("gender", "male", 0.36, 1.2),
    seg("placement", "feed", 0.55, 0.95, "feed"), seg("placement", "reels", 0.3, 1.1, "reels"),
    seg("placement", "stories", 0.15, 1.3, "stories"),
  ];
}

// Business context (skips DB + funnelEstimator). Margin known → a real profit verdict.
export function syntheticContext() {
  return {
    // target_cpa mirrors what resolveBusinessContext now pulls from a real v5 plan's top-level
    // target_cpa_cents, so the synthetic economics fact sheet matches production behavior.
    margin_pct: 0.55, aov_cents: 5800, price_cents: 5900, target_cpa_cents: 2500,
    industry_benchmark: {
      ctr: 0.014, cvr: 0.025, cpm: 2200, source: "WordStream Meta Ads Benchmarks 2025",
      confidence: "moderate", ai_generated: true,
      all_sources: ["WordStream Meta Ads Industry Benchmarks 2025", "Revealbot Meta Ads Benchmarks 2025"],
      ranges: {
        ctr_pct: { low: 0.8, mid: 1.4, high: 2.2, source: "WordStream 2025", year: 2025 },
        cvr_pct: { low: 1.5, mid: 2.5, high: 4.0, source: "WordStream 2025", year: 2025 },
        cpm_cents: { low: 1500, mid: 2200, high: 3000, source: "Revealbot 2025", year: 2025 },
      },
    },
  };
}

export function syntheticEntity() {
  return { id: SYNTHETIC_CAMPAIGN_ID, name: "Glow Serum — Summer Scale Test", product_id: null };
}

// A Blot-built plan for the synthetic campaign, in the REAL persisted v5 plan_data shape
// (llmPlanToPlanData output): CPA fields at top level, ad sets under campaigns[], risks in
// decision_notes. Run through buildPlanSummary at analysis time. The bet is deliberately a
// LOW-confidence one: a $22 expected CPA under a $31.90 break-even (projected profitable, but
// off category benchmarks, not the campaign's own data). Actuals land at $24.58 — slightly
// above the $22 estimate but well under the break-even bar — so the analyzer must honor the
// reframe: judge profit off the real break-even, weight the estimate by its low confidence, and
// check whether the flagged risks (thin pixel, low-confidence estimate) came true.
export function syntheticRawPlan() {
  return {
    plan_version: "5.0",
    built_at: "2026-06-17T00:00:00.000Z",
    objective: "OUTCOME_SALES",

    // The bar + the one projection, carried with its confidence + provenance.
    target_cpa_cents: 2500,
    break_even_cpa_cents: 3190,
    expected_cpa_cents: 2200,
    expected_cpa_confidence: "low",
    expected_cpa_source: "funnel_estimator_sourced",

    daily_budget_cents: 11000,
    budget_cents: 11000,
    budget_period: "daily",
    schedule: { start_date: "2026-06-17", duration_days: 30 },

    product_focus: {
      product_id: "syn_glow_serum",
      name: "Glow Serum",
      price_cents: 5900,
      margin_percent: 55,
      image_url: null,
      landing_url: "https://glow.example/products/serum",
    },

    campaigns: [
      {
        purpose: "prospecting",
        campaign_role: "acquisition",
        delivery_type: "MANUAL",
        objective: "OUTCOME_SALES",
        budget_cents: 11000,
        budget_period: "daily",
        ad_sets: [
          {
            name: "Broad Advantage+",
            role: "cold",
            audience_type: "cold",
            targeting: {
              countries: ["US"],
              regions: [],
              custom_locations: [],
              age_min: 18,
              age_max: 65,
              advantage_audience: true,
              interests: [],
            },
            optimization_event: "PURCHASE",
            creative_brief: {
              angle: "Real results in 14 days",
              rationale: "UGC before/after beat the studio shot in the last test, so lead with proof.",
            },
            kill_rules: null,
            refresh_cadence_days: 14,
          },
        ],
      },
    ],

    // The risks Blot flagged at launch — the read checks whether they materialized.
    decision_notes: [
      {
        key: "profitability_estimate_low_confidence",
        severity: "warn",
        title: "The $22 projected cost per sale is a low-confidence estimate",
        detail: "It comes from category benchmarks, not this product's own data, so treat it as a starting point we tighten once real delivery lands. The real bar is the $31.90 break-even.",
      },
      {
        key: "pixel_low_signal",
        severity: "warn",
        title: "Pixel has thin purchase history",
        detail: "Your pixel has 8 purchase events in the last 28 days. Meta typically needs at least 10 to optimize reliably on purchases — below that, CPAs are unstable in the first week.",
      },
    ],

    audit: { created_at: "2026-06-17T00:00:00.000Z", generated_by: "llm_plan_articulator" },
  };
}

// Shape the campaign-detail route (/api/ads/meta/campaigns/[id]) returns, so the
// detail page opens for the synthetic id without a real Meta call.
export function syntheticMetaCampaign() {
  const fresh = buildSyntheticFresh();
  const d = fresh.campaignDetail;
  return {
    id: SYNTHETIC_CAMPAIGN_ID, name: "Glow Serum — Summer Scale Test",
    // `status` must be title-case to match getCampaigns' transform — the campaigns
    // table keys "live" off `status === "Active"` (uppercase falls through to archived).
    status: "Active", effectiveStatus: "ACTIVE", objective: "Conversions",
    dailyBudget: d.dailyBudget, lifetimeBudget: 0,
    startTime: d.startTime, endTime: null, stopTime: null, createdTime: d.startTime,
    insights: fresh.lifetime, isSpending: true,
  };
}
