import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the admin client BEFORE importing the route
const upsertCalls = [];
const mockState = {
  metrics: [],
  profiles: [],
  plans: [],
};

vi.mock("@/services/database/admin", () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: null, error: { code: "42883" } }), // force aggregateDirectly path
    from: (table) => {
      const builder = {
        _table: table,
        _filters: {},
        _selects: null,
        select: function (s) { this._selects = s; return this; },
        eq:    function (c, v) { this._filters[c] = v; return this; },
        gt:    function (c, v) { this._filters[`${c}>`] = v; return this; },
        in:    function (c, vs) { this._filters[c] = vs; return this; },
        upsert: async function (row, opts) { upsertCalls.push({ row, opts, table: this._table }); return { error: null }; },
        order: function () { return this; },
        limit: function () { return this; },
        maybeSingle: async function () { return { data: null }; },
        then: undefined,
      };
      // Make the chain awaitable for select-only queries
      builder.then = (resolve) => {
        if (table === "campaign_metrics_daily") return resolve({ data: mockState.metrics, error: null });
        if (table === "business_profiles") return resolve({ data: mockState.profiles });
        if (table === "campaign_plans") return resolve({ data: mockState.plans });
        return resolve({ data: [] });
      };
      return builder;
    },
  }),
}));

import { GET } from "../route";

const ENV_BACKUP = process.env.CRON_SECRET;

beforeEach(() => {
  upsertCalls.length = 0;
  mockState.metrics = [];
  mockState.profiles = [];
  mockState.plans = [];
  process.env.CRON_SECRET = "test-secret";
});

function buildRequest() {
  return { headers: { get: () => "Bearer test-secret" } };
}

function dailyRows(userId, campaignId, n, perDayOverrides = {}) {
  return Array.from({ length: n }, () => ({
    user_id: userId, campaign_id: campaignId,
    spend_cents: 10000, impressions: 5000, reach: 4000,
    clicks: 100, link_clicks: 80, conversions: 5,
    purchases: 5, leads: 0, conversion_value_cents: 50000,
    frequency: 1.5, ...perDayOverrides,
  }));
}

describe("aggregate-benchmarks — Phase E v5 dimensions", () => {
  it("rejects requests without bearer token", async () => {
    const res = await GET({ headers: { get: () => "" } });
    expect(res.status).toBe(401);
  });

  it("returns insufficient_data when no campaigns qualify", async () => {
    mockState.metrics = [];
    const res = await GET(buildRequest());
    const body = await res.json();
    expect(["insufficient_data", "no_data"]).toContain(body.status);
    expect(upsertCalls.length).toBe(0);
  });

  it("upserts row with audience_role + margin_tier dims (Phase E)", async () => {
    // 5 campaigns × 7 days each = clears the 5-campaign threshold
    mockState.metrics = [];
    for (let i = 0; i < 5; i++) {
      mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    }
    mockState.profiles = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce", profit_margin_percent: 60,
    }));
    mockState.plans = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: {
        objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000,
        audience: { ad_sets: [{ role: "prospecting" }] },
      },
    }));

    const res = await GET(buildRequest());
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(upsertCalls.length).toBeGreaterThan(0);
    const row = upsertCalls[0].row;
    expect(row.audience_role).toBe("prospecting");
    expect(row.margin_tier).toBe("HIGH");  // 60% → HIGH
    expect(row.objective).toBe("SALES");
    expect(row.industry).toBe("Retail & E-commerce");
  });

  it("uses onConflict matching the v5 unique key (incl audience_role, margin_tier)", async () => {
    mockState.metrics = [];
    for (let i = 0; i < 5; i++) mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    mockState.profiles = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce", profit_margin_percent: 30,
    }));
    mockState.plans = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: { objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000 },
    }));

    await GET(buildRequest());
    const onConflict = upsertCalls[0].opts.onConflict;
    expect(onConflict).toContain("audience_role");
    expect(onConflict).toContain("margin_tier");
    expect(onConflict).toContain("period");
  });

  it("preserves the 5-campaign threshold (4 campaigns → not published)", async () => {
    mockState.metrics = [];
    for (let i = 0; i < 4; i++) mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    mockState.profiles = Array.from({ length: 4 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce", profit_margin_percent: 30,
    }));
    mockState.plans = Array.from({ length: 4 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: { objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000 },
    }));

    const res = await GET(buildRequest());
    const body = await res.json();
    expect(body.published).toBe(0);
    expect(upsertCalls.length).toBe(0);
  });

  it("buckets separately by margin_tier (HIGH vs MID buckets don't collapse)", async () => {
    // 5 high-margin + 5 mid-margin → 2 buckets, both clear the 5-threshold
    mockState.metrics = [];
    for (let i = 0; i < 10; i++) mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    mockState.profiles = Array.from({ length: 10 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce",
      profit_margin_percent: i < 5 ? 60 : 30, // 5 HIGH, 5 MID
    }));
    mockState.plans = Array.from({ length: 10 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: { objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000 },
    }));

    await GET(buildRequest());
    const tiers = upsertCalls.map((c) => c.row.margin_tier).sort();
    expect(tiers).toEqual(["HIGH", "MID"]);
  });

  it("v5 funnel-stage rate columns are NULL (Phase F populates)", async () => {
    mockState.metrics = [];
    for (let i = 0; i < 5; i++) mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    mockState.profiles = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce", profit_margin_percent: 30,
    }));
    mockState.plans = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: { objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000 },
    }));

    await GET(buildRequest());
    const row = upsertCalls[0].row;
    expect(row.median_lpv_rate_pct).toBe(null);
    expect(row.median_atc_per_lpv_pct).toBe(null);
    expect(row.median_purchase_per_atc_pct).toBe(null);
  });

  it("missing audience info defaults audience_role to 'all'", async () => {
    mockState.metrics = [];
    for (let i = 0; i < 5; i++) mockState.metrics.push(...dailyRows(`u${i}`, `c${i}`, 7));
    mockState.profiles = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`, industry: "Retail & E-commerce", profit_margin_percent: 30,
    }));
    // plan_data without audience.ad_sets
    mockState.plans = Array.from({ length: 5 }, (_, i) => ({
      user_id: `u${i}`,
      plan_data: { objective: "SALES", daily_budget_cents: 3000, aov_cents: 5000 },
    }));

    await GET(buildRequest());
    expect(upsertCalls[0].row.audience_role).toBe("all");
  });
});
