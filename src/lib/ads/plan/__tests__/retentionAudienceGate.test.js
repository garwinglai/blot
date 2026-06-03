import { describe, it, expect } from "vitest";
import { buildSalesPlan } from "../buildSalesPlan";
import { buildLeadsPlan } from "../buildLeadsPlan";

// A cohort that justifies retention (count 2), paired with NO past-customers
// audience. Before the gate, buildRetentionTargeting threw; now both builders
// degrade to prospecting-only with an honest audit note.
const COHORT_TRIGGERS_RETENTION = { size: 1450, repeat_rate: 0.34, match_count: 1450 };

const SALES_BASE = {
  brand_name: "Acme",
  product_focus: { product_id: "p1", name: "Candle", price_cents: 4500, margin_percent: 55 },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", duration_days: 14 },
  pixel_id: "px_1",
  cohort: COHORT_TRIGGERS_RETENTION,
};

const LEADS_BASE = {
  brand_name: "Northwind",
  // Low CPL so budget isn't the limiter — isolates the audience gate (not budget)
  // as the reason a second ad set is or isn't built.
  product_focus: { product_id: "offer", name: "Offer", price_cents: 4500, margin_percent: 55 },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", duration_days: 14 },
  conversion_location: "INSTANT_FORM",
  page_id: "pg_1",
  cohort: COHORT_TRIGGERS_RETENTION,
};

function adSetCountAudit(structure) {
  return structure.audit.entries.find((e) => e.key === "ad_set_count");
}

describe("retention audience gate — degrade to prospecting-only when no audience", () => {
  it("SALES: with a past-customers audience, retention still builds (2 ad sets)", () => {
    const s = buildSalesPlan({
      ...SALES_BASE,
      customer_list_audiences: { past_customers_audience_id: "6000001", list_name: "Customers" },
    });
    expect(s.ad_sets).toHaveLength(2);
    expect(adSetCountAudit(s).output.count).toBe(2);
  });

  it("SALES: without an audience, degrades to 1 ad set instead of throwing", () => {
    expect(() => buildSalesPlan({ ...SALES_BASE, customer_list_audiences: null })).not.toThrow();
    const s = buildSalesPlan({ ...SALES_BASE, customer_list_audiences: null });
    expect(s.ad_sets).toHaveLength(1);
    expect(s.ad_sets[0].budget_split_pct).toBe(100);
    expect(adSetCountAudit(s).output.count).toBe(1);
    expect(adSetCountAudit(s).reason_code).toBe("retention_no_audience");
  });

  it("LEADS: without an audience, degrades to 1 ad set instead of throwing", () => {
    expect(() => buildLeadsPlan({ ...LEADS_BASE, customer_list_audiences: null })).not.toThrow();
    const l = buildLeadsPlan({ ...LEADS_BASE, customer_list_audiences: null });
    expect(l.ad_sets).toHaveLength(1);
    expect(l.ad_sets[0].budget_split_pct).toBe(100);
    expect(adSetCountAudit(l).reason_code).toBe("retention_no_audience");
  });
});
