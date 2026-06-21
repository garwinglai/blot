/**
 * Objective profiles — the framework that makes the analyzer correct for ANY
 * Meta campaign, not just ecom sales.
 *
 * Every objective optimizes for a different result and runs a different funnel.
 * Judging a lead-gen or awareness campaign with an ecom purchase funnel invents
 * phantom problems ("zero add-to-cart" on a campaign that has no cart). A profile
 * declares, per objective family:
 *   - the funnel stages that actually exist (and which benchmark gates each step)
 *   - the result event the campaign is paid to produce
 *   - whether the result carries revenue (ROAS applies) or is judged on cost-per-result
 *   - the plain-language labels the report and UI use
 *
 * buildDiagnosis is profile-driven: add an objective here, the whole pipeline
 * adapts. Benchmarks are coarse fallbacks (used only when the account has no
 * usable own-history baseline) — kept rough on purpose, the synthesis is told so.
 */

// Each stage: { key, label, rateKey?, from? }. `from` is the prior stage the
// rate divides by; the entry stage (impressions/reach) has neither.
export const OBJECTIVE_PROFILES = {
  sales: {
    key: "sales",
    label: "Sales",
    revenue: true,
    resultStage: "purchases",
    resultLabel: "Purchase",
    resultRateLabel: "Buy rate",
    costLabel: "Cost per purchase",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
      { key: "add_to_carts", label: "Add to cart", rateKey: "atc_per_lpv", from: "landing_page_views" },
      { key: "initiate_checkouts", label: "Checkout started", rateKey: "checkout_per_atc", from: "add_to_carts" },
      { key: "purchases", label: "Purchases", rateKey: "purchase_per_checkout", from: "initiate_checkouts" },
    ],
    benchmarks: { ctr: 0.01, lpv_per_click: 0.8, atc_per_lpv: 0.1, checkout_per_atc: 0.5, purchase_per_checkout: 0.4 },
  },

  leads: {
    key: "leads",
    label: "Leads",
    revenue: false,
    resultStage: "leads",
    resultLabel: "Lead",
    resultRateLabel: "Lead rate",
    costLabel: "Cost per lead",
    // On-site lead forms run impressions → clicks → landing page view → lead.
    // Instant forms never load a page (LPV = 0); the dynamic funnel drops the LPV
    // stage in that case so it doesn't manufacture a false leak.
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
      { key: "leads", label: "Leads", rateKey: "lead_per_lpv", from: "landing_page_views" },
    ],
    benchmarks: { ctr: 0.01, lpv_per_click: 0.8, lead_per_lpv: 0.1, lead_per_click: 0.08 },
  },

  traffic: {
    key: "traffic",
    label: "Traffic",
    revenue: false,
    resultStage: "landing_page_views",
    resultLabel: "Landing page view",
    resultRateLabel: "Page load rate",
    costLabel: "Cost per landing page view",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "landing_page_views", label: "Landing page views", rateKey: "lpv_per_click", from: "clicks" },
    ],
    benchmarks: { ctr: 0.01, lpv_per_click: 0.8 },
  },

  engagement: {
    key: "engagement",
    label: "Engagement",
    revenue: false,
    resultStage: "engagement",
    resultLabel: "Engagement",
    resultRateLabel: "Engagement rate",
    costLabel: "Cost per engagement",
    shallow: true, // no deep funnel — judged on volume + cost + reach/frequency
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "engagement", label: "Engagements", rateKey: "engagement_per_impression", from: "impressions" },
    ],
    benchmarks: { engagement_per_impression: 0.01 },
  },

  awareness: {
    key: "awareness",
    label: "Awareness",
    revenue: false,
    resultStage: "reach",
    resultLabel: "People reached",
    resultRateLabel: null, // reach has no "conversion rate"
    costLabel: "Cost per 1,000 people reached",
    shallow: true, // judged on reach, CPM, and frequency, not a click funnel
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "reach", label: "People reached" },
    ],
    benchmarks: {},
  },

  app: {
    key: "app",
    label: "App installs",
    revenue: false,
    resultStage: "installs",
    resultLabel: "Install",
    resultRateLabel: "Install rate",
    costLabel: "Cost per install",
    stages: [
      { key: "impressions", label: "Impressions" },
      { key: "clicks", label: "Clicks", rateKey: "ctr", from: "impressions" },
      { key: "installs", label: "Installs", rateKey: "install_per_click", from: "clicks" },
    ],
    benchmarks: { ctr: 0.01, install_per_click: 0.25 },
  },
};

/**
 * Map a Meta objective string (ODAX OUTCOME_* or a legacy objective) to a
 * profile. Matches on substrings so both eras work. Defaults to sales — Blot's
 * core is revenue DTC, and sales is the only revenue-aware profile — but the
 * objective is a reliable Meta field, so the default rarely applies.
 */
export function profileForObjective(objective) {
  const o = String(objective || "").toUpperCase();
  if (!o) return OBJECTIVE_PROFILES.sales;
  if (o.includes("LEAD")) return OBJECTIVE_PROFILES.leads;
  if (o.includes("APP")) return OBJECTIVE_PROFILES.app;
  if (o.includes("SALES") || o.includes("CONVERSION") || o.includes("CATALOG")) return OBJECTIVE_PROFILES.sales;
  if (o.includes("TRAFFIC") || o.includes("LINK_CLICK")) return OBJECTIVE_PROFILES.traffic;
  if (o.includes("AWARENESS") || o.includes("REACH") || o.includes("BRAND")) return OBJECTIVE_PROFILES.awareness;
  if (o.includes("ENGAGEMENT") || o.includes("VIDEO") || o.includes("MESSAGE") || o.includes("LIKE") || o.includes("POST"))
    return OBJECTIVE_PROFILES.engagement;
  return OBJECTIVE_PROFILES.sales;
}

// Objectives whose result is tracked off-platform (pixel / SDK), so a missing
// result count can mean broken tracking — used by the operational pixel check.
export function isTrackedObjective(objective) {
  const p = profileForObjective(objective);
  return p.key === "sales" || p.key === "leads" || p.key === "app";
}
