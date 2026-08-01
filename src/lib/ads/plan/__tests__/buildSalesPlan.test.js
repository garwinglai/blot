import { describe, it, expect } from "vitest";
import { buildSalesPlan } from "../buildSalesPlan";

const BASE_INPUT = {
  brand_name: "Acme Candles",
  product_focus: {
    product_id: "gid://shopify/Product/789",
    name: "Blackthorn Candle",
    price_cents: 4500,
    margin_percent: 55,
  },
  geo: { type: "nationwide", countries: ["US"] },
  budget: { period: "daily", daily_budget_cents: 50000 },
  schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
  pixel_id: "123456789",
  customer_list_audiences: {
    past_customers_audience_id: "6000001",
    value_based_audience_id: "6000002",
    lookalike_audience_id: "6000003",
    lookalike_source: "value_based",
    lookalike_countries: ["US"],
    list_name: "Acme Customers",
  },
  cohort: { size: 1450, repeat_rate: 0.34, avg_ltv_cents: 8200, match_count: null },
};

describe("buildSalesPlan — bid strategy (posture-driven)", () => {
  it("default (no posture) → automatic bidding, no cap", () => {
    const out = buildSalesPlan(BASE_INPUT);
    expect(out.campaign.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(out.campaign.bid_amount_cents).toBeNull();
  });

  it("profit_protective → cost cap at break-even (aov * margin% = 4500 * 55% = 2475)", () => {
    const out = buildSalesPlan({ ...BASE_INPUT, bid_posture: "profit_protective" });
    expect(out.campaign.bid_strategy).toBe("COST_CAP");
    expect(out.campaign.bid_amount_cents).toBe(2475);
    expect(out.campaign.bid_rationale).toContain("break-even");
  });

  it("aggressive posture stays automatic (bid cap needs prior data, not a cold launch)", () => {
    const out = buildSalesPlan({ ...BASE_INPUT, bid_posture: "aggressive" });
    expect(out.campaign.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(out.campaign.bid_amount_cents).toBeNull();
  });

  it("profit_protective with no margin → automatic (no amount-less cap)", () => {
    const noMargin = { ...BASE_INPUT, product_focus: { ...BASE_INPUT.product_focus, margin_percent: 0 } };
    const out = buildSalesPlan({ ...noMargin, bid_posture: "profit_protective" });
    expect(out.campaign.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(out.campaign.bid_amount_cents).toBeNull();
  });

  it("with a basket AOV present, break-even keys on UNIT PRICE, not the basket", () => {
    // Product: $45 unit price, $99 basket AOV. Break-even must use the honest
    // unit price for a cold conversion — the basket is display context only.
    const withBasket = {
      ...BASE_INPUT,
      product_focus: { ...BASE_INPUT.product_focus, price_cents: 4500, aov_cents: 9900, margin_percent: 55 },
    };
    const out = buildSalesPlan(withBasket);
    expect(out.economics.revenue_per_order_cents).toBe(4500); // unit price, not 9900
    expect(out.economics.aov_cents).toBe(9900);               // true basket, display only
    expect(out.economics.price_cents).toBe(4500);
    // target_cpa = 4500 × 0.55 × 0.70 = 1732 (off the price, NOT 9900).
    expect(out.economics.target_cpa_cents).toBe(1732);
  });
});

describe("buildSalesPlan", () => {
  describe("happy path — DTC with retention triggered", () => {
    it("produces a 2-ad-set plan with correct shape", () => {
      const out = buildSalesPlan(BASE_INPUT);

      expect(out.campaign.objective).toBe("OUTCOME_SALES");
      expect(out.campaign.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
      expect(out.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_SALES");
      expect(out.campaign.daily_budget_cents).toBe(50000);
      expect(out.campaign.lifetime_budget_cents).toBeNull();
      expect(out.campaign.promoted_object.pixel_id).toBe("123456789");
      expect(out.campaign.promoted_object.custom_event_type).toBe("PURCHASE");

      expect(out.ad_sets).toHaveLength(2);
      expect(out.ad_sets[0].role).toBe("prospecting");
      expect(out.ad_sets[0].budget_split_pct).toBe(75);
      expect(out.ad_sets[0].targeting.targeting_automation.advantage_audience).toBe(1);
      expect(out.ad_sets[0].targeting.custom_audiences).toHaveLength(1);
      expect(out.ad_sets[0].targeting.custom_audiences[0].role).toBe("lookalike_1pct");
      expect(out.ad_sets[0].targeting.excluded_custom_audiences).toHaveLength(1);
      expect(out.ad_sets[0].targeting.excluded_custom_audiences[0].role).toBe("past_customers");

      expect(out.ad_sets[1].role).toBe("retention");
      expect(out.ad_sets[1].budget_split_pct).toBe(25);
      expect(out.ad_sets[1].targeting.targeting_automation.advantage_audience).toBe(0);
      expect(out.ad_sets[1].targeting.custom_audiences[0].role).toBe("past_customers");
      expect(out.ad_sets[1].targeting.excluded_custom_audiences).toHaveLength(0);
    });

    it("target_cpa is $17.33 ($45 × 55% × 0.70)", () => {
      const out = buildSalesPlan(BASE_INPUT);
      // 4500 * 0.55 * 0.70 = 1732.5 → floor = 1732
      expect(out.economics.target_cpa_cents).toBe(1732);
    });

    it("optimization event is PURCHASE (weekly conversions well above 50)", () => {
      const out = buildSalesPlan(BASE_INPUT);
      expect(out.ad_sets[0].optimization_event).toBe("PURCHASE");
      expect(out.ad_sets[0].optimization_goal).toBe("OFFSITE_CONVERSIONS");
    });

    it("age range defaults to 18-65", () => {
      const out = buildSalesPlan(BASE_INPUT);
      expect(out.ad_sets[0].targeting.age_range).toEqual({ min: 18, max: 65 });
    });

    it("audit entries cover all major decisions", () => {
      const out = buildSalesPlan(BASE_INPUT);
      const keys = out.audit.entries.map((e) => e.key);
      expect(keys).toContain("target_cpa_cents");
      expect(keys).toContain("optimization_event");
      expect(keys).toContain("ad_set_count");
      expect(keys).toContain("ads_per_ad_set");
    });
  });

  describe("no cohort — prospecting only", () => {
    it("returns 1 ad set when cohort is null", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, cohort: null });
      expect(out.ad_sets).toHaveLength(1);
      expect(out.ad_sets[0].role).toBe("prospecting");
      expect(out.ad_sets[0].budget_split_pct).toBe(100);
    });

    it("no customer_list_audiences → empty custom_audiences on prospecting", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, customer_list_audiences: null, cohort: null });
      expect(out.ad_sets[0].targeting.custom_audiences).toEqual([]);
      expect(out.ad_sets[0].targeting.excluded_custom_audiences).toEqual([]);
    });
  });

  describe("small budget — cascade to ATC", () => {
    it("falls to ADD_TO_CART when weekly purchases < 50 but ATC ≥ 50", () => {
      const out = buildSalesPlan({
        ...BASE_INPUT,
        budget: { period: "daily", daily_budget_cents: 10000 },  // $100/day
      });
      // weekly = 10000 * 7 / 1732 ≈ 40 purchases → ATC ≈ 160 → cascades to ATC
      expect(out.ad_sets[0].optimization_event).toBe("ADD_TO_CART");
    });
  });

  describe("B2B high-CPA — retention blocked by budget", () => {
    it("returns 1 ad set for $500/day at high CPA", () => {
      const out = buildSalesPlan({
        ...BASE_INPUT,
        product_focus: { ...BASE_INPUT.product_focus, price_cents: 50000, margin_percent: 80 },
        cohort: { size: 2000, repeat_rate: 0.30, avg_ltv_cents: 100000, match_count: null },
      });
      // target_cpa = 50000 * 0.80 * 0.70 = 28000 ($280)
      // min per ad set = 28000 * 50/7 ≈ 200000 ($2000/day)
      // 25% retention split = $125/day < $2000 → insufficient
      expect(out.ad_sets).toHaveLength(1);
      const adSetAudit = out.audit.entries.find((e) => e.key === "ad_set_count");
      expect(adSetAudit.reason_code).toBe("budget_insufficient");
    });
  });

  describe("no pixel — cascade to LINK_CLICK", () => {
    it("forces LINK_CLICK when pixel_id is null, regardless of budget", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, pixel_id: null });
      // Budget math would pick PURCHASE (>50/week), but no pixel → LINK_CLICK
      expect(out.ad_sets[0].optimization_event).toBe("LINK_CLICK");
      expect(out.ad_sets[0].optimization_goal).toBe("LINK_CLICKS");
    });

    it("promoted_object.pixel_id and custom_event_type are both null", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, pixel_id: null });
      expect(out.campaign.promoted_object.pixel_id).toBeNull();
      expect(out.campaign.promoted_object.custom_event_type).toBeNull();
    });

    it("audit entry explains the pixel gap, not a budget scold", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, pixel_id: null });
      const entry = out.audit.entries.find((e) => e.key === "optimization_event");
      expect(entry.reason_code).toBe("no_pixel_fallback");
      expect(entry.inputs.has_pixel).toBe(false);
      expect(entry.explanation).toMatch(/pixel/i);
    });
  });

  describe("lifetime budget", () => {
    it("derives daily from lifetime / duration", () => {
      const out = buildSalesPlan({
        ...BASE_INPUT,
        budget: { period: "lifetime", lifetime_budget_cents: 700000 },  // $7000 over 14 days = $500/day
        schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
      });
      expect(out.campaign.daily_budget_cents).toBeNull();
      expect(out.campaign.lifetime_budget_cents).toBe(700000);
    });
  });

  describe("aov_cents_override (per-plan past Meta AOV)", () => {
    const OVERRIDE = {
      cents: 7300, // $73 — basket revenue, higher than the $45 unit price
      sample: 47,
      window_days: 90,
      synced_at: "2026-05-04T20:00:00.000Z",
      campaign_id: "120210000000000000",
      campaign_name: "Spring Sale 2026",
    };

    it("economics.revenue_per_order_cents = override.cents when supplied", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, aov_cents_override: OVERRIDE });
      // The override raises the break-even base (revenue_per_order_cents), not
      // the true basket aov_cents (which stays sourced from the product).
      expect(out.economics.revenue_per_order_cents).toBe(7300);
    });

    it("target_cpa is computed off the override AOV, not product price", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, aov_cents_override: OVERRIDE });
      // 7300 × 0.55 × 0.70 = 2810.5 → floor = 2810. Without override it'd be 1732.
      expect(out.economics.target_cpa_cents).toBe(2810);
    });

    it("aov_provenance records the past_meta_campaign source with full metadata", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, aov_cents_override: OVERRIDE });
      expect(out.economics.aov_provenance).toEqual({
        source: "past_meta_campaign",
        campaign_id: "120210000000000000",
        campaign_name: "Spring Sale 2026",
        sample: 47,
        window_days: 90,
        synced_at: "2026-05-04T20:00:00.000Z",
      });
    });

    it("aov_provenance defaults to product_price when override is absent", () => {
      const out = buildSalesPlan(BASE_INPUT);
      expect(out.economics.aov_provenance).toEqual({ source: "product_price" });
    });

    it("audit log records aov_override decision separately from target_cpa", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, aov_cents_override: OVERRIDE });
      const overrideEntry = out.audit.entries.find((e) => e.key === "aov_override");
      expect(overrideEntry).toBeDefined();
      expect(overrideEntry.reason_code).toBe("past_meta_campaign_aov");
      expect(overrideEntry.output).toBe(7300);
      expect(overrideEntry.inputs.product_unit_price_cents).toBe(4500);
      expect(overrideEntry.inputs.sample).toBe(47);
    });

    it("target_cpa audit entry shows the override AOV (not product price)", () => {
      const out = buildSalesPlan({ ...BASE_INPUT, aov_cents_override: OVERRIDE });
      const entry = out.audit.entries.find((e) => e.key === "target_cpa_cents");
      expect(entry.inputs.aov_cents).toBe(7300);
    });

    it("no aov_override audit entry when override is absent", () => {
      const out = buildSalesPlan(BASE_INPUT);
      const overrideEntry = out.audit.entries.find((e) => e.key === "aov_override");
      expect(overrideEntry).toBeUndefined();
    });
  });
});
