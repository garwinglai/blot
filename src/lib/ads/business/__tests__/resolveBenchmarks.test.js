import { describe, it, expect } from "vitest";
import {
  toAovBracket,
  toBudgetBracket,
  deriveGeoRegion,
  deriveProductType,
  resolveBenchmarks,
} from "../resolveBenchmarks";

// ── Bracket helpers ─────────────────────────────────────────────────────────

describe("toAovBracket", () => {
  it("null/zero → 0_25", () => {
    expect(toAovBracket(null)).toBe("0_25");
    expect(toAovBracket(0)).toBe("0_25");
    expect(toAovBracket(-100)).toBe("0_25");
  });
  it("$10 (1000 cents) → 0_25", () => {
    expect(toAovBracket(1000)).toBe("0_25");
  });
  it("$25 (2500 cents) → 25_75", () => {
    expect(toAovBracket(2500)).toBe("25_75");
  });
  it("$50 (5000 cents) → 25_75", () => {
    expect(toAovBracket(5000)).toBe("25_75");
  });
  it("$75 (7500 cents) → 75_200", () => {
    expect(toAovBracket(7500)).toBe("75_200");
  });
  it("$150 (15000 cents) → 75_200", () => {
    expect(toAovBracket(15000)).toBe("75_200");
  });
  it("$200 (20000 cents) → 200_plus", () => {
    expect(toAovBracket(20000)).toBe("200_plus");
  });
  it("$500 (50000 cents) → 200_plus", () => {
    expect(toAovBracket(50000)).toBe("200_plus");
  });
});

describe("toBudgetBracket", () => {
  it("null/zero → 0_15", () => {
    expect(toBudgetBracket(null)).toBe("0_15");
    expect(toBudgetBracket(0)).toBe("0_15");
  });
  it("$10/day (1000 cents) → 0_15", () => {
    expect(toBudgetBracket(1000)).toBe("0_15");
  });
  it("$15/day (1500 cents) → 15_50", () => {
    expect(toBudgetBracket(1500)).toBe("15_50");
  });
  it("$30/day (3000 cents) → 15_50", () => {
    expect(toBudgetBracket(3000)).toBe("15_50");
  });
  it("$50/day (5000 cents) → 50_150", () => {
    expect(toBudgetBracket(5000)).toBe("50_150");
  });
  it("$150/day (15000 cents) → 150_plus", () => {
    expect(toBudgetBracket(15000)).toBe("150_plus");
  });
  it("$500/day (50000 cents) → 150_plus", () => {
    expect(toBudgetBracket(50000)).toBe("150_plus");
  });
});

// ── Geo region derivation ───────────────────────────────────────────────────

describe("deriveGeoRegion", () => {
  it("no states → national", () => {
    expect(deriveGeoRegion(null)).toBe("national");
    expect(deriveGeoRegion({})).toBe("national");
    expect(deriveGeoRegion({ states: [] })).toBe("national");
  });
  it("single northeast state → us_northeast", () => {
    expect(deriveGeoRegion({ states: ["NY"] })).toBe("us_northeast");
    expect(deriveGeoRegion({ states: ["MA"] })).toBe("us_northeast");
  });
  it("multiple same-region states → that region", () => {
    expect(deriveGeoRegion({ states: ["CA", "OR", "WA"] })).toBe("us_west");
    expect(deriveGeoRegion({ states: ["IL", "OH", "MI"] })).toBe("us_midwest");
    expect(deriveGeoRegion({ states: ["FL", "GA", "NC"] })).toBe("us_southeast");
  });
  it("mixed-region states → national", () => {
    expect(deriveGeoRegion({ states: ["NY", "CA"] })).toBe("national");
    expect(deriveGeoRegion({ states: ["FL", "IL", "TX"] })).toBe("national");
  });
  it("all 50 states → national", () => {
    const all = ["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
      "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
      "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
      "VA","WA","WV","WI","WY"];
    expect(deriveGeoRegion({ states: all })).toBe("national");
  });
});

// ── Product type derivation ─────────────────────────────────────────────────

describe("deriveProductType", () => {
  it("null → physical_product (default)", () => {
    expect(deriveProductType(null)).toBe("physical_product");
    expect(deriveProductType(undefined)).toBe("physical_product");
  });
  it("product industry → physical_product", () => {
    expect(deriveProductType("Retail & E-commerce")).toBe("physical_product");
    expect(deriveProductType("Fashion & Apparel")).toBe("physical_product");
  });
  it("mixed industry → physical_product", () => {
    expect(deriveProductType("Fitness & Sports")).toBe("physical_product");
  });
  it("saas industry → digital_product", () => {
    expect(deriveProductType("Technology & SaaS")).toBe("digital_product");
  });
  it("service industry → service", () => {
    expect(deriveProductType("Professional Services")).toBe("service");
    expect(deriveProductType("Restaurants & Food Service")).toBe("service");
  });
  it("unknown industry → service (model fallback)", () => {
    // inferBusinessModel falls back to "service" for unmapped industries
    expect(deriveProductType("Underwater Basket Weaving")).toBe("service");
  });
});

// ── resolveBenchmarks fallback chain ────────────────────────────────────────

describe("resolveBenchmarks", () => {
  it("falls back to industry_objective (L5) when no supabase but objective known", async () => {
    // Master §6: L5 (industry × objective curated) is preferred over L6 (pooled)
    // when the objective is known. Phase E preserves the existing source label.
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Retail & E-commerce",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_objective");
    expect(result.layer).toBe("L5");
    expect(result.confidence).toBe("moderate");
    expect(result.cpmCents).toBeTypeOf("number");
    expect(result.ctrPct).toBeTypeOf("number");
  });

  it("falls back to industry_external (L6) when objective is missing", async () => {
    // Without an objective, L5 lookup short-circuits and we land at L6 pooled.
    const mockSupabase = {};
    const result = await resolveBenchmarks({
      supabase: mockSupabase,
      industry: "Retail & E-commerce",
      objective: null, // missing
    });
    expect(result.source).toBe("industry_external");
    expect(result.layer).toBe("L6");
  });

  it("falls back to cross-industry when unknown industry", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Underwater Basket Weaving",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_cross_industry");
    expect(result.confidence).toBe("low");
    expect(result.cpmCents).toBeTypeOf("number");
    expect(result.ctrPct).toBeTypeOf("number");
  });

  it("falls back to cross-industry when null industry", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: null,
      objective: "SALES",
    });
    expect(result.source).toBe("industry_cross_industry");
    expect(result.confidence).toBe("low");
  });

  it("returns industry-objective (L5) benchmarks for known industries", async () => {
    // Beauty industry × SALES is in industryObjectiveBenchmarks (L5), so the
    // L5 layer answers and we never fall through to L6 pooled. Master §6.
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Beauty & Personal Care",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_objective");
    expect(result.layer).toBe("L5");
    expect(result.ctrPct).toBeTypeOf("number");
    expect(result.cvrPct).toBeTypeOf("number");
  });

  it("returns blot_platform for exact match with enough campaigns", async () => {
    // Mock supabase that returns a platform benchmark match
    const mockRow = {
      campaign_count: 15,
      median_cpm_cents: 1200,
      median_ctr_pct: "2.10",
      median_cvr_pct: "1.80",
      median_cpa_cents: 3200,
      median_roas: "2.50",
    };
    const mockSupabase = mockSupabaseChain(mockRow);

    const result = await resolveBenchmarks({
      supabase: mockSupabase,
      industry: "Retail & E-commerce",
      aovCents: 5000,
      dailyBudgetCents: 3000,
      objective: "SALES",
      geoRegion: "national",
    });
    expect(result.source).toBe("blot_platform");
    expect(result.confidence).toBe("high");
    expect(result.cpmCents).toBe(1200);
    expect(result.ctrPct).toBe(2.1);
    expect(result.cvrPct).toBe(1.8);
    expect(result.cpaCents).toBe(3200);
    expect(result.roas).toBe(2.5);
    expect(result.campaignCount).toBe(15);
  });

  it("falls through exact match with < 10 campaigns to relaxed", async () => {
    // First query (exact): returns only 3 campaigns (not enough)
    // Second query (relaxed): returns 8 campaigns (enough)
    let callCount = 0;
    const mockSupabase = {
      from: () => ({
        select: () => {
          const chain = {
            eq: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => {
              callCount++;
              if (callCount === 1) {
                // Exact match: not enough campaigns
                return { data: { campaign_count: 3, median_cpm_cents: 1000, median_ctr_pct: "1.5", median_cvr_pct: "1.0", median_cpa_cents: 4000, median_roas: "1.5" } };
              }
              // Relaxed match: enough
              return { data: { campaign_count: 8, median_cpm_cents: 1100, median_ctr_pct: "1.8", median_cvr_pct: "1.5", median_cpa_cents: 3500, median_roas: "2.0" } };
            },
          };
          return chain;
        },
      }),
    };

    const result = await resolveBenchmarks({
      supabase: mockSupabase,
      industry: "Retail & E-commerce",
      aovCents: 5000,
      dailyBudgetCents: 3000,
      objective: "SALES",
    });
    expect(result.source).toBe("blot_platform_relaxed");
    expect(result.confidence).toBe("moderate");
    expect(result.cpmCents).toBe(1100);
  });

  it("falls through to L5 industry_objective when platform queries throw", async () => {
    // L1/L2 are skipped (no userId). L3/L4 throws → caught, falls through.
    // L5 has Retail × SALES, so we land there.
    const mockSupabase = {
      from: () => ({
        select: () => {
          throw new Error("DB connection failed");
        },
      }),
    };

    const result = await resolveBenchmarks({
      supabase: mockSupabase,
      industry: "Retail & E-commerce",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_objective");
    expect(result.layer).toBe("L5");
    expect(result.confidence).toBe("moderate");
  });

  it("attaches layer + dataVolume metadata on every layer", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Retail & E-commerce",
      objective: "SALES",
    });
    expect(result.layer).toBe("L5");
    expect(result.layerName).toBe("industry_objective_curated");
    expect(result.dataVolume).toEqual({ campaigns: null, events: null });
    expect(result.attributionText).toContain("industry-objective");
  });

  it("L7 cross-industry surfaces correct attribution text", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Underwater Basket Weaving",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_cross_industry");
    expect(result.layer).toBe("L7");
    expect(result.attributionText).toBe("Cross-industry baseline — limited confidence");
  });
});

// ── 7-layer cascade integration (Phase E) ───────────────────────────────────

describe("resolveBenchmarks — L1/L2 cascade", () => {
  const NOW = Date.now();
  const daysAgo = (n) => new Date(NOW - n * 86_400_000).toISOString();

  // Build a mock that handles routes:
  //   products.calibrated_metrics → maybeSingle
  //   product_learnings (with product_id filter) → list (L1)
  //   product_learnings (no product_id filter) → list (L2)
  //   platform_benchmarks → maybeSingle
  function mockCascade({ product = null, l1Learnings = null, l2Learnings = null, platformRow = null }) {
    return {
      from: (table) => ({
        select: () => {
          const filters = {};
          const chain = {
            eq: (col, val) => { filters[col] = val; return chain; },
            in: () => chain,
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => {
              if (table === "products") return { data: product };
              if (table === "platform_benchmarks") return { data: platformRow };
              // product_learnings readiness probe (hasUserLearnings): a LIMIT-1
              // existence check. Reflect whether this fixture has any learnings
              // so the probe gates L1/L2 the same way the real data would.
              if (table === "product_learnings") {
                const any = (l1Learnings?.length || 0) + (l2Learnings?.length || 0) > 0;
                return { data: any ? { id: "pl_probe" } : null };
              }
              return { data: null };
            },
            then: undefined,
          };
          if (table === "product_learnings") {
            chain.then = (resolve) => {
              const rows = filters.product_id ? (l1Learnings ?? []) : (l2Learnings ?? []);
              resolve({ data: rows });
            };
          }
          return chain;
        },
      }),
    };
  }

  it("L1 hit → returned with HIGH confidence", async () => {
    const result = await resolveBenchmarks({
      supabase: mockCascade({
        product: { calibrated_metrics: { meta_cpa_cents: 4000, meta_ctr_pct: 1.5 } },
        l1Learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES",
            actual_metrics: { cpa_cents: 4000, ctr_pct: 1.5, conversions: 50, impressions: 50000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce",
    });
    expect(result.layer).toBe("L1");
    expect(result.confidence).toBe("high");
    expect(result.attributionText).toContain("for this product");
  });

  it("L1 fail (no recent campaigns) → falls through to L2 if brand has data", async () => {
    const result = await resolveBenchmarks({
      supabase: mockCascade({
        product: { calibrated_metrics: {} },
        l1Learnings: [],  // L1 fails — no rows for this product
        l2Learnings: [
          { created_at: daysAgo(10), objective: "OUTCOME_SALES",
            actual_metrics: { cpm_cents: 1200, ctr_pct: 1.5, hook_rate_pct: 25, impressions: 50000 } },
        ],
      }),
      userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce",
    });
    expect(result.layer).toBe("L2");
    expect(result.confidence).toBe("high");
    // BINDING: L2 returns brand-driven metrics only
    expect(result.metrics).not.toHaveProperty("cvrPct");
  });

  it("L1+L2 fail + L3 platform-exact match → L3 returned", async () => {
    const result = await resolveBenchmarks({
      supabase: mockCascade({
        product: { calibrated_metrics: {} },
        l1Learnings: [],
        l2Learnings: [],
        platformRow: { campaign_count: 15, median_cpm_cents: 1200, median_ctr_pct: "2.10", median_cvr_pct: "1.80", median_cpa_cents: 3200, median_roas: "2.50" },
      }),
      userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce",
      aovCents: 5000, dailyBudgetCents: 3000,
    });
    expect(result.layer).toBe("L3");
    expect(result.source).toBe("blot_platform");
    expect(result.confidence).toBe("high");
  });

  it("L1+L2 fail + no platform match → falls through to L5/L6", async () => {
    const result = await resolveBenchmarks({
      supabase: mockCascade({
        product: { calibrated_metrics: {} },
        l1Learnings: [],
        l2Learnings: [],
        platformRow: null,
      }),
      userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce",
      aovCents: 5000, dailyBudgetCents: 3000,
    });
    // Retail × SALES is in L5 industryObjectiveBenchmarks
    expect(["L5", "L6", "L7"]).toContain(result.layer);
  });

  it("L1 throws → caught, falls through to L2", async () => {
    const supabase = {
      from: (table) => ({
        select: () => ({
          eq: () => {
            if (table === "products") {
              return { eq: () => ({ maybeSingle: async () => { throw new Error("DB down"); } }) };
            }
            return { eq: () => ({ order: () => ({ then: (r) => r({ data: [] }) }) }) };
          },
        }),
      }),
    };
    const result = await resolveBenchmarks({
      supabase, userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce",
    });
    // L1 caught, L2 empty, falls to L5
    expect(["L5", "L6", "L7"]).toContain(result.layer);
  });

  it("audienceRole dim passed through to platform query (margin_tier removed 2026-05-01)", async () => {
    let capturedFilters = null;
    const supabase = {
      from: (table) => ({
        select: () => {
          const filters = {};
          const chain = {
            eq: (col, val) => { filters[col] = val; return chain; },
            order: () => chain,
            limit: () => chain,
            maybeSingle: async () => {
              if (table === "platform_benchmarks") {
                capturedFilters = { ...filters };
                return { data: { campaign_count: 12, median_cpm_cents: 1000, median_ctr_pct: 1.5, median_cvr_pct: 1.0, median_cpa_cents: 5000, audience_role: "prospecting" } };
              }
              return { data: null };
            },
            then: (r) => r({ data: [] }),
          };
          return chain;
        },
      }),
    };
    const result = await resolveBenchmarks({
      supabase, userId: "u1", objective: "SALES",
      industry: "Retail & E-commerce", aovCents: 5000, dailyBudgetCents: 3000,
      audienceRole: "prospecting",
    });
    expect(capturedFilters?.audience_role).toBe("prospecting");
    expect(capturedFilters?.margin_tier).toBeUndefined();
    expect(result.layer).toBe("L3");
    expect(result.audienceRole).toBe("prospecting");
    expect(result.marginTier).toBeUndefined();
  });
});

// ── Readiness short-circuit: proves the wasted L1-L4 queries are skipped ─────

describe("resolveBenchmarks — readiness short-circuit", () => {
  it("empty probes → skips the L1-L4 query stack, lands on L5 with only the 2 probe reads", async () => {
    const calls = {};
    const supabase = {
      from: (table) => {
        calls[table] = (calls[table] || 0) + 1;
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => ({ data: null }), // probes see no data → skip
          then: (resolve) => resolve({ data: [] }),
        };
        return chain;
      },
    };

    const result = await resolveBenchmarks({
      supabase, userId: "u1", productId: "p1", objective: "SALES",
      industry: "Retail & E-commerce", aovCents: 5000, dailyBudgetCents: 3000,
    });

    // Falls through to the curated tables (the verified production reality).
    expect(["L5", "L6", "L7"]).toContain(result.layer);
    // product_learnings touched ONCE (the hasUserLearnings probe) — NOT again by
    // L1's learnings list or L2's aggregate. Without the gate this would be 3.
    expect(calls.product_learnings).toBe(1);
    // L1's products.calibrated_metrics read never happens (L1 skipped entirely).
    expect(calls.products ?? 0).toBe(0);
    // platform_benchmarks touched ONCE (the hasPlatformBenchmarks probe) — NOT
    // by L3 exact + L4's up-to-4 relaxation steps. Without the gate this is ≥2.
    expect(calls.platform_benchmarks).toBe(1);
  });
});

// ── Mock helper ─────────────────────────────────────────────────────────────

function mockSupabaseChain(returnData) {
  return {
    from: () => ({
      select: () => {
        const chain = {
          eq: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => ({ data: returnData }),
        };
        return chain;
      },
    }),
  };
}
