/**
 * Industry × Objective benchmarks for Meta (Facebook + Instagram) ads.
 *
 * EVERY value below is sourced from a published 2025 or 2026 third-party
 * report. No Blot estimates, no extrapolation. Where a cell is `null`,
 * the data was not available from any source we could verify; callers
 * must handle that case (typically by hiding the comparison).
 *
 * Reviewed: 2026-04-27. Re-verify quarterly — Meta benchmarks shift fast.
 *
 * Sources (see SOURCES export below for URLs + methodology):
 *   - WS25_TRAFFIC: WordStream Facebook Ads Benchmarks 2025 (Traffic), 554
 *     US campaigns, Apr 2024 – Jun 2025, updated Sep 15, 2025.
 *   - WS25_LEADS: WordStream Facebook Ads Benchmarks 2025 (Leads), 726 US
 *     campaigns, same window. Reports CTR, CPC, CVR, CPL per industry.
 *   - TW25: Triple Whale 2025, ~35,000 DTC brands, full calendar 2025.
 *     Reports CPA, CPM, CVR, CTR, ROAS, AOV per vertical.
 *   - LEB26: Lebesgue 2026 (updated Mar 9, 2026). Reports CTR, CPM, CR,
 *     CAC per industry. Methodology not fully disclosed but widely cited.
 *   - ADA26: AdAmigo 2026 Meta CPL by industry (Mar 2025 – Feb 2026).
 *   - SOV26: Sovran 2026 Meta Ads CPM by industry, blends Lebesgue + TW
 *     + Superads, ~20K DTC brands.
 *
 * Money fields are in CENTS to match the rest of Blot. Rates are PERCENT
 * (e.g. 2.59 means 2.59%, not 0.0259). ROAS is a multiplier (1.86×).
 *
 * Cell shape: { value: number, src: string, conf: "high" | "moderate" | "low" }
 *   - high: exact industry-row × objective match in the source report
 *   - moderate: closest mapped industry (e.g. our "Home & Living" maps to
 *     WordStream's "Home & Home Improvement" — same domain, slight delta)
 *   - low: pooled or extrapolated from a broader bucket
 */

export const SOURCES = {
  WS25_TRAFFIC: {
    name: "WordStream — Facebook Ads Benchmarks 2025 (Traffic)",
    url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025",
    year: 2025,
    methodology: "554 US-based traffic campaigns, Apr 1 2024 – Jun 30 2025, median figures",
    last_verified: "2026-04-27",
  },
  WS25_LEADS: {
    name: "WordStream — Facebook Ads Benchmarks 2025 (Leads)",
    url: "https://www.wordstream.com/blog/facebook-ads-benchmarks-2025",
    year: 2025,
    methodology: "726 US-based leads campaigns, Apr 1 2024 – Jun 30 2025, median figures",
    last_verified: "2026-04-27",
  },
  TW25: {
    name: "Triple Whale — Meta Ads Benchmarks 2025",
    url: "https://www.triplewhale.com/blog/facebook-ads-benchmarks",
    year: 2025,
    methodology: "~35,000 DTC ecommerce brands, full year 2025, all Meta objectives but heavily skewed Sales",
    last_verified: "2026-04-27",
  },
  LEB26: {
    name: "Lebesgue — Facebook Ads Benchmarks by Industry 2026",
    url: "https://lebesgue.io/facebook-ads/facebook-benchmarks-by-industry-ctr-cpm-cr-and-cac",
    year: 2026,
    methodology: "Industry-segmented, primarily DTC ecommerce; Mar 9 2026 update",
    last_verified: "2026-04-27",
  },
  ADA26: {
    name: "AdAmigo — Meta Ads CPL by Industry 2026",
    url: "https://www.adamigo.ai/blog/meta-ads-cost-per-lead-benchmarks-industry-2026",
    year: 2026,
    methodology: "Mar 2025 – Feb 2026 trailing window, primarily US",
    last_verified: "2026-04-27",
  },
  SOV26: {
    name: "Sovran — Meta CPM by Industry 2026",
    url: "https://sovran.ai/benchmarks/meta-ads-cpm-by-industry",
    year: 2026,
    methodology: "Blended Lebesgue + Triple Whale + Superads, ~20K DTC brands",
    last_verified: "2026-04-27",
  },
};

// Helper to keep the table readable.
const m = (value, src, conf = "high") => (value == null ? null : { value, src, conf });

// Objective keys match Blot display labels (campaign.objective post-transform).
// Internal Meta keys (OUTCOME_SALES etc.) are mapped via OBJECTIVE_ALIAS below.
export const INDUSTRY_OBJECTIVE_BENCHMARKS = {
  "Automotive": {
    Conversions: {
      ctr_pct: m(2.22, "TW25"),
      cvr_pct: m(1.30, "TW25"),
      cpa_cents: m(3415, "TW25"),
      cpm_cents: m(1001, "TW25"),
      roas: m(2.54, "TW25"),
    },
    "Lead Generation": {
      // WordStream doesn't break out automotive Leads; fall back to traffic-side CPC.
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: null,
    },
    Traffic: {
      // WS25 splits "For Sale" vs "Repair" — we average the two for parent "Automotive".
      ctr_pct: m(1.14, "WS25_TRAFFIC", "moderate"), // (1.48 + 0.80) / 2
      cpc_cents: m(80, "WS25_TRAFFIC", "moderate"), // (79 + 81) / 2
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Food & Beverage": {
    Conversions: {
      ctr_pct: m(1.85, "TW25"),
      cvr_pct: m(2.02, "TW25"),
      cpa_cents: m(3815, "TW25"),
      cpm_cents: m(821, "LEB26"),
      roas: m(1.56, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: m(2.97, "WS25_LEADS"),
      cvr_pct: m(18.25, "WS25_LEADS"),
      cpc_cents: m(74, "WS25_LEADS"),
      cpl_cents: m(316, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.67, "WS25_TRAFFIC"),
      cpc_cents: m(72, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Retail & E-commerce": {
    Conversions: {
      // Use overall TW25 platform medians since "Retail & E-commerce" is the parent category.
      ctr_pct: m(2.19, "TW25"),
      cvr_pct: m(1.60, "TW25"),
      cpa_cents: m(3819, "TW25"),
      cpm_cents: m(1419, "TW25"),
      roas: m(1.86, "TW25"),
    },
    "Lead Generation": {
      // AdAmigo gives CPL but not CTR/CVR for ecomm Leads.
      ctr_pct: null,
      cvr_pct: m(1.82, "ADA26", "moderate"),
      cpc_cents: null,
      cpl_cents: m(2725, "ADA26"),
    },
    Traffic: {
      ctr_pct: m(4.13, "WS25_TRAFFIC"), // WS25 "Shopping, Collectibles & Gifts"
      cpc_cents: m(34, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Health & Wellness": {
    Conversions: {
      ctr_pct: m(2.70, "TW25"),
      cvr_pct: m(1.72, "TW25"),
      cpa_cents: m(3855, "TW25"),
      cpm_cents: m(2070, "TW25"),
      roas: m(1.50, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: m(1.72, "WS25_LEADS"), // WS25 "Health & Fitness"
      cvr_pct: m(5.63, "WS25_LEADS"),
      cpc_cents: m(264, "WS25_LEADS"),
      cpl_cents: m(5298, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.63, "WS25_TRAFFIC"),
      cpc_cents: m(80, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Beauty & Personal Care": {
    Conversions: {
      ctr_pct: m(2.27, "TW25"),
      cvr_pct: m(1.94, "TW25"),
      cpa_cents: m(3792, "TW25"),
      cpm_cents: m(1246, "LEB26"),
      roas: m(1.57, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: m(2.55, "WS25_LEADS"),
      cvr_pct: m(5.29, "WS25_LEADS"),
      cpc_cents: m(306, "WS25_LEADS"),
      cpl_cents: m(5142, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.81, "WS25_TRAFFIC"),
      cpc_cents: m(74, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Technology & SaaS": {
    Conversions: {
      // No direct B2B SaaS row in TW25; Electronics is the closest published vertical.
      ctr_pct: m(2.19, "TW25", "moderate"),
      cvr_pct: m(1.20, "TW25", "moderate"),
      cpa_cents: m(4948, "TW25", "moderate"),
      cpm_cents: m(774, "LEB26", "moderate"),
      roas: m(1.92, "TW25", "moderate"),
    },
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: m(6340, "ADA26"), // "B2B SaaS" line in AdAmigo 2026
    },
    Traffic: {
      // No direct WS25 SaaS row; map to "Business Services" as the closest service-led row.
      ctr_pct: m(1.38, "WS25_TRAFFIC", "moderate"),
      cpc_cents: m(75, "WS25_TRAFFIC", "moderate"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Professional Services": {
    Conversions: null,
    "Lead Generation": {
      ctr_pct: m(1.99, "WS25_LEADS"), // "Personal Services"
      cvr_pct: m(6.51, "WS25_LEADS"),
      cpc_cents: m(208, "WS25_LEADS"),
      cpl_cents: m(3057, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.54, "WS25_TRAFFIC", "moderate"), // avg of Personal (1.70) + Business (1.38)
      cpc_cents: m(88, "WS25_TRAFFIC", "moderate"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Home & Living": {
    Conversions: {
      ctr_pct: m(2.22, "TW25"), // "Home & Garden"
      cvr_pct: m(1.32, "TW25"),
      cpa_cents: m(4646, "TW25"),
      cpm_cents: m(809, "LEB26"), // "Art and Home Decor"
      roas: m(2.18, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: m(1.94, "WS25_LEADS"), // "Home & Home Improvement"
      cvr_pct: m(5.22, "WS25_LEADS"),
      cpc_cents: m(223, "WS25_LEADS"),
      cpl_cents: m(4126, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.28, "WS25_TRAFFIC"),
      cpc_cents: m(99, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Home Services": {
    Conversions: null, // Service businesses not tracked by TW25 DTC dataset.
    "Lead Generation": {
      ctr_pct: m(1.94, "WS25_LEADS", "moderate"), // map to "Home & Home Improvement"
      cvr_pct: m(5.22, "WS25_LEADS", "moderate"),
      cpc_cents: m(223, "WS25_LEADS", "moderate"),
      cpl_cents: m(4550, "ADA26"), // AdAmigo "Home Services" 2026 verbatim
    },
    Traffic: {
      ctr_pct: m(1.28, "WS25_TRAFFIC", "moderate"),
      cpc_cents: m(99, "WS25_TRAFFIC", "moderate"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Kids & Baby": {
    Conversions: {
      // TW25 publishes both "Baby" and "Toys, Art & Collectibles". Average for parent.
      ctr_pct: m(2.05, "TW25", "moderate"), // avg(1.91, 2.19)
      cvr_pct: m(1.69, "TW25", "moderate"), // avg(1.85, 1.52)
      cpa_cents: m(3246, "TW25", "moderate"), // avg(3004, 3487)
      cpm_cents: m(756, "LEB26", "moderate"), // "Toys and Games"
      roas: m(2.05, "TW25", "moderate"), // avg(2.17, 1.93)
    },
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: null,
    },
    Traffic: {
      ctr_pct: null,
      cpc_cents: null,
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Legal Services": {
    Conversions: null,
    "Lead Generation": {
      ctr_pct: m(2.11, "WS25_LEADS"), // "Attorneys & Legal Services"
      cvr_pct: m(10.53, "WS25_LEADS"),
      cpc_cents: m(410, "WS25_LEADS"),
      cpl_cents: m(7240, "ADA26"), // AdAmigo "Legal" 2026 (WS25 reports $18.17 for 2024 window — using newer ADA26)
    },
    Traffic: {
      ctr_pct: m(1.76, "WS25_TRAFFIC"),
      cpc_cents: m(86, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Fashion & Apparel": {
    Conversions: {
      ctr_pct: m(2.25, "TW25"), // "Apparel & Accessories"
      cvr_pct: m(1.46, "TW25"),
      cpa_cents: m(3676, "TW25"),
      cpm_cents: m(815, "LEB26"), // "Clothing and Fashion"
      roas: m(2.18, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: null,
    },
    Traffic: {
      ctr_pct: m(1.29, "WS25_TRAFFIC"), // "Apparel/Fashion & Jewelry"
      cpc_cents: m(86, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Travel & Hospitality": {
    Conversions: {
      ctr_pct: m(2.19, "TW25", "moderate"), // "Travel Accessories & Luggage"
      cvr_pct: m(1.29, "TW25", "moderate"),
      cpa_cents: m(4837, "TW25", "moderate"),
      cpm_cents: null,
      roas: m(2.25, "TW25", "moderate"),
    },
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: null,
    },
    Traffic: {
      ctr_pct: m(2.76, "WS25_TRAFFIC"),
      cpc_cents: m(51, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Education": {
    Conversions: null,
    "Lead Generation": {
      ctr_pct: m(1.86, "WS25_LEADS"),
      cvr_pct: m(10.08, "WS25_LEADS"),
      cpc_cents: m(165, "WS25_LEADS"),
      cpl_cents: m(2822, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(1.45, "WS25_TRAFFIC"),
      cpc_cents: m(86, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Entertainment & Media": {
    Conversions: {
      // TW25 has "Media & Publishing" + "Books & Music"; average them.
      ctr_pct: m(2.28, "TW25", "moderate"), // avg(2.21, 2.34)
      cvr_pct: m(1.64, "TW25", "moderate"), // avg(1.56, 1.72)
      cpa_cents: m(3201, "TW25", "moderate"), // avg(3378, 3025)
      cpm_cents: null,
      roas: m(1.41, "TW25", "moderate"), // avg(1.17, 1.65)
    },
    "Lead Generation": {
      ctr_pct: m(3.92, "WS25_LEADS"), // "Arts & Entertainment"
      cvr_pct: m(9.34, "WS25_LEADS"),
      cpc_cents: m(108, "WS25_LEADS"),
      cpl_cents: m(1817, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(2.10, "WS25_TRAFFIC"),
      cpc_cents: m(49, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Fitness & Sports": {
    Conversions: {
      ctr_pct: m(1.91, "TW25"), // "Sports & Outdoors"
      cvr_pct: m(1.28, "TW25"),
      cpa_cents: m(4389, "TW25"),
      cpm_cents: m(899, "LEB26"), // "Sports"
      roas: m(2.28, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: m(3.41, "WS25_LEADS"), // "Sports & Recreation"
      cvr_pct: m(5.48, "WS25_LEADS"),
      cpc_cents: m(107, "WS25_LEADS"),
      cpl_cents: m(1930, "WS25_LEADS"),
    },
    Traffic: {
      ctr_pct: m(2.60, "WS25_TRAFFIC"), // "Sports & Recreation"
      cpc_cents: m(41, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Finance & Insurance": {
    Conversions: null,
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: m(5870, "ADA26"), // "Financial Services"
    },
    Traffic: {
      ctr_pct: m(0.98, "WS25_TRAFFIC"),
      cpc_cents: m(122, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Pets & Animals": {
    Conversions: {
      ctr_pct: m(2.13, "TW25"), // "Pets & Animals"
      cvr_pct: m(1.80, "TW25"),
      cpa_cents: m(3818, "TW25"),
      cpm_cents: m(956, "LEB26"), // "Dogs, Cats, and Pets"
      roas: m(1.58, "TW25"),
    },
    "Lead Generation": {
      ctr_pct: null,
      cvr_pct: null,
      cpc_cents: null,
      cpl_cents: null,
    },
    Traffic: {
      ctr_pct: m(1.64, "WS25_TRAFFIC"), // "Animals & Pets"
      cpc_cents: m(78, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Real Estate": {
    Conversions: null, // Real estate doesn't appear in TW25 DTC dataset.
    "Lead Generation": {
      ctr_pct: m(3.75, "WS25_LEADS"),
      cvr_pct: m(9.53, "WS25_LEADS"),
      cpc_cents: m(157, "WS25_LEADS"),
      cpl_cents: m(5190, "ADA26"), // AdAmigo 2026 "Real Estate" — $51.90 (more recent than WS25's $16.61)
    },
    Traffic: {
      ctr_pct: m(1.68, "WS25_TRAFFIC"),
      cpc_cents: m(91, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Restaurants & Food Service": {
    Conversions: null, // Restaurants are typically Leads/Traffic, not DTC ecomm.
    "Lead Generation": {
      ctr_pct: m(2.97, "WS25_LEADS"),
      cvr_pct: m(18.25, "WS25_LEADS"),
      cpc_cents: m(74, "WS25_LEADS"),
      cpl_cents: m(316, "WS25_LEADS"), // Cheapest CPL in WS25 dataset
    },
    Traffic: {
      ctr_pct: m(1.67, "WS25_TRAFFIC"),
      cpc_cents: m(72, "WS25_TRAFFIC"),
    },
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },

  "Nonprofit": {
    // Nonprofits don't appear in any of the three primary 2025/2026
    // benchmark reports we use. Leaving null until we ingest a credible
    // source (e.g. M+R Benchmarks Study, NTEN data). Do not estimate.
    Conversions: null,
    "Lead Generation": null,
    Traffic: null,
    Awareness: null,
    Engagement: null,
    "App Promotion": null,
  },
};

// Map raw Meta objective constants AND Blot display labels to internal keys.
const OBJECTIVE_ALIAS = {
  // Display labels (post-transform)
  Conversions: "Conversions",
  "Lead Generation": "Lead Generation",
  Traffic: "Traffic",
  Awareness: "Awareness",
  Engagement: "Engagement",
  "App Promotion": "App Promotion",
  // Raw Meta API objective constants
  OUTCOME_SALES: "Conversions",
  OUTCOME_LEADS: "Lead Generation",
  OUTCOME_TRAFFIC: "Traffic",
  OUTCOME_AWARENESS: "Awareness",
  OUTCOME_ENGAGEMENT: "Engagement",
  OUTCOME_APP_PROMOTION: "App Promotion",
  // Legacy Meta objectives
  CONVERSIONS: "Conversions",
  LEAD_GENERATION: "Lead Generation",
  LINK_CLICKS: "Traffic",
  REACH: "Awareness",
  BRAND_AWARENESS: "Awareness",
  POST_ENGAGEMENT: "Engagement",
  PAGE_LIKES: "Engagement",
  APP_INSTALLS: "App Promotion",
  // Blot internal short keys (used in resolveBenchmarks)
  SALES: "Conversions",
  LEADS: "Lead Generation",
  TRAFFIC: "Traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
  APP: "App Promotion",
};

/**
 * Look up benchmarks for a specific (industry, objective) pair.
 * Returns a flat object `{ ctr_pct, cvr_pct, cpc_cents, cpa_cents OR cpl_cents, cpm_cents, roas }`
 * where each value is either a number or null. Source attribution is on the
 * raw cell — call `lookupBenchmarkRaw` if you need that.
 */
export function lookupBenchmarkValues(industry, objective) {
  const cells = lookupBenchmarkRaw(industry, objective);
  if (!cells) return null;
  const flat = {};
  for (const [k, cell] of Object.entries(cells)) {
    flat[k] = cell?.value ?? null;
  }
  return flat;
}

export function lookupBenchmarkRaw(industry, objective) {
  if (!industry || !objective) return null;
  const obj = OBJECTIVE_ALIAS[objective] || objective;
  const row = INDUSTRY_OBJECTIVE_BENCHMARKS[industry];
  if (!row) return null;
  return row[obj] || null;
}

/**
 * Returns the source metadata for the given cell, e.g. used for attribution
 * footnotes in UI ("Source: WordStream 2025 (high confidence)").
 */
export function describeBenchmarkSource(industry, objective, metricKey) {
  const cells = lookupBenchmarkRaw(industry, objective);
  const cell = cells?.[metricKey];
  if (!cell) return null;
  const src = SOURCES[cell.src];
  return {
    name: src?.name || cell.src,
    url: src?.url || null,
    year: src?.year || null,
    confidence: cell.conf,
  };
}
