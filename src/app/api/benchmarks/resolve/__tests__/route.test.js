import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock auth + admin client + resolveBenchmarks BEFORE importing route
const mockState = {
  user: { id: "u1" },
  authError: null,
  businessProfile: { industry: "Retail & E-commerce" },
  economics: { aov_cents_override: 5000, aov_cents: null },
  resolverArgs: null,
  resolverReturn: null,
};

vi.mock("@/lib/utils/withAuth", () => ({
  getAuthUser: async () => ({
    user: mockState.user,
    supabase: {
      from: (table) => {
        if (table === "business_economics") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: mockState.economics }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              order: () => ({
                limit: () => ({
                  maybeSingle: async () => ({ data: mockState.businessProfile }),
                }),
              }),
            }),
          }),
        };
      },
    },
    error: mockState.authError,
  }),
}));

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({}),
}));

vi.mock("@/lib/ads/business/resolveBenchmarks", () => ({
  resolveBenchmarks: async (args) => {
    mockState.resolverArgs = args;
    return mockState.resolverReturn;
  },
}));

import { GET } from "../route";

beforeEach(() => {
  mockState.user = { id: "u1" };
  mockState.authError = null;
  mockState.businessProfile = { industry: "Retail & E-commerce" };
  mockState.economics = { aov_cents_override: 5000, aov_cents: null };
  mockState.resolverArgs = null;
  mockState.resolverReturn = {
    source: "blot_platform", layer: "L3", layerName: "blot_platform_exact",
    confidence: "high", cpmCents: 1200, ctrPct: 1.5, cvrPct: 1.8, cpaCents: 3200,
    cpcCents: null, cplCents: null, cppCents: null, roas: 2.5, frequency: 1.4,
    lpvRatePct: 60, atcPerLpvPct: 12, purchasePerAtcPct: 25,
    campaignCount: 47, dataVolume: { campaigns: 47, events: null },
    attributionText: "Based on 47 similar Blot campaigns",
    audienceRole: "prospecting",
  };
});

function makeReq(qs) {
  return { url: `https://x.test/api/benchmarks/resolve?${qs}` };
}

describe("/api/benchmarks/resolve — Phase E", () => {
  it("rejects unauthenticated requests", async () => {
    mockState.user = null;
    mockState.authError = new Error("nope");
    const res = await GET(makeReq("objective=SALES"));
    expect(res.status).toBe(401);
  });

  it("returns null benchmarks when industry missing", async () => {
    mockState.businessProfile = { industry: null };
    const res = await GET(makeReq("objective=SALES"));
    const body = await res.json();
    expect(body.benchmarks).toBe(null);
    expect(body.meta.reason).toBe("industry_not_set");
  });

  it("passes v5 dims (productId, audienceRole) to resolveBenchmarks", async () => {
    await GET(makeReq("objective=SALES&productId=p1&audienceRole=prospecting"));
    expect(mockState.resolverArgs.productId).toBe("p1");
    expect(mockState.resolverArgs.audienceRole).toBe("prospecting");
    expect(mockState.resolverArgs.userId).toBe("u1");
  });

  it("legacy callers (no v5 dims) → resolver receives null/undefined for them", async () => {
    await GET(makeReq("objective=SALES&dailyBudgetCents=3000&aovCents=5000"));
    expect(mockState.resolverArgs.productId).toBe(null);
    expect(mockState.resolverArgs.audienceRole).toBe(null);
    expect(mockState.resolverArgs.aovCents).toBe(5000);
  });

  it("response surfaces v5 funnel-stage rates in benchmarks block", async () => {
    const res = await GET(makeReq("objective=SALES"));
    const body = await res.json();
    expect(body.benchmarks.lpvRatePct).toBe(60);
    expect(body.benchmarks.atcPerLpvPct).toBe(12);
    expect(body.benchmarks.purchasePerAtcPct).toBe(25);
  });

  it("response surfaces layer + dataVolume + attributionText in meta block", async () => {
    const res = await GET(makeReq("objective=SALES"));
    const body = await res.json();
    expect(body.meta.layer).toBe("L3");
    expect(body.meta.layerName).toBe("blot_platform_exact");
    expect(body.meta.dataVolume).toEqual({ campaigns: 47, events: null });
    expect(body.meta.attributionText).toContain("47 similar Blot campaigns");
  });

  it("legacy benchmarks block keys (cpmCents, ctrPct, etc.) preserved", async () => {
    const res = await GET(makeReq("objective=SALES"));
    const body = await res.json();
    expect(body.benchmarks.cpmCents).toBe(1200);
    expect(body.benchmarks.ctrPct).toBe(1.5);
    expect(body.benchmarks.cvrPct).toBe(1.8);
    expect(body.benchmarks.cpaCents).toBe(3200);
    expect(body.benchmarks.roas).toBe(2.5);
    expect(body.benchmarks.frequency).toBe(1.4);
  });

  it("aovCents override from query param wins over profile default", async () => {
    await GET(makeReq("objective=SALES&aovCents=9999"));
    expect(mockState.resolverArgs.aovCents).toBe(9999);
  });

  it("Meta-style objective label (Conversions) maps to SALES", async () => {
    await GET(makeReq("objective=Conversions"));
    expect(mockState.resolverArgs.objective).toBe("SALES");
  });
});
