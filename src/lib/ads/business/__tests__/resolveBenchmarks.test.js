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
  it("product → physical_product", () => {
    expect(deriveProductType("product")).toBe("physical_product");
  });
  it("ecommerce → physical_product", () => {
    expect(deriveProductType("ecommerce")).toBe("physical_product");
  });
  it("saas → digital_product", () => {
    expect(deriveProductType("saas")).toBe("digital_product");
  });
  it("service → service", () => {
    expect(deriveProductType("service")).toBe("service");
  });
  it("restaurant → service", () => {
    expect(deriveProductType("restaurant")).toBe("service");
  });
  it("other → physical_product", () => {
    expect(deriveProductType("other")).toBe("physical_product");
  });
  it("handles uppercase", () => {
    expect(deriveProductType("SAAS")).toBe("digital_product");
    expect(deriveProductType("Ecommerce")).toBe("physical_product");
  });
  it("unknown string → physical_product", () => {
    expect(deriveProductType("unknown_type")).toBe("physical_product");
  });
});

// ── resolveBenchmarks fallback chain ────────────────────────────────────────

describe("resolveBenchmarks", () => {
  it("falls back to industry_external when no supabase", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Retail & E-commerce",
      businessType: "ecommerce",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_external");
    expect(result.confidence).toBe("moderate");
    expect(result.cpmCents).toBeTypeOf("number");
    expect(result.ctrPct).toBeTypeOf("number");
    expect(result.cvrPct).toBeTypeOf("number");
  });

  it("falls back to industry_external when missing required dims", async () => {
    const mockSupabase = {};
    const result = await resolveBenchmarks({
      supabase: mockSupabase,
      industry: "Retail & E-commerce",
      businessType: null, // missing
      objective: "SALES",
    });
    expect(result.source).toBe("industry_external");
  });

  it("falls back to cross-industry when unknown industry", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Underwater Basket Weaving",
      businessType: "other",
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
      businessType: "product",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_cross_industry");
    expect(result.confidence).toBe("low");
  });

  it("returns correct industry benchmarks for known industries", async () => {
    const result = await resolveBenchmarks({
      supabase: null,
      industry: "Beauty & Personal Care",
      businessType: "ecommerce",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_external");
    expect(result.ctrPct).toBe(1.8); // Beauty CTR from industryBenchmarks
    expect(result.cvrPct).toBe(2.1); // Beauty CVR from industryBenchmarks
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
      businessType: "ecommerce",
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
      businessType: "ecommerce",
      aovCents: 5000,
      dailyBudgetCents: 3000,
      objective: "SALES",
    });
    expect(result.source).toBe("blot_platform_relaxed");
    expect(result.confidence).toBe("moderate");
    expect(result.cpmCents).toBe(1100);
  });

  it("falls through to external when platform queries throw", async () => {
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
      businessType: "ecommerce",
      objective: "SALES",
    });
    expect(result.source).toBe("industry_external");
    expect(result.confidence).toBe("moderate");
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
