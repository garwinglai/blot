import { describe, it, expect } from "vitest";
import { seedManualPlan } from "../seedManualPlan";
import { buildCompleteness } from "../completeness";
import { isV5Plan } from "@/hooks/plan/planViewModel";
import { getAdSets } from "../adSetAccessors";
import { buildAdSetGeoUpdate } from "../adSetEditTransforms";
import { deepMergePlanData } from "../planEditTransforms";

const product = {
  dbId: "11111111-1111-1111-1111-111111111111",
  title: "Ellie Pad",
  price_cents: 4900,
  aov_cents: 6200,
  margin_percent: 62,
  product_url: "https://example.com/ellie",
  images: [{ url: "https://cdn.example.com/ellie.jpg" }],
};

describe("seedManualPlan", () => {
  it("is a v5 plan the existing surfaces can read", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES", product, brandName: "Ellie" });
    expect(isV5Plan(pd)).toBe(true);
    expect(pd.campaigns).toHaveLength(1);
    expect(getAdSets(pd)).toHaveLength(1);
  });

  it("marks itself manual so the builder and the prompt can tell", () => {
    expect(seedManualPlan({ objective: "OUTCOME_SALES" }).source).toBe("manual");
  });

  it("carries the objective the owner picked", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_LEADS" });
    expect(pd.objective).toBe("OUTCOME_LEADS");
    expect(pd.campaigns[0].objective).toBe("OUTCOME_LEADS");
  });

  it("keeps Meta's own defaults, which are not decisions", () => {
    const c = seedManualPlan({ objective: "OUTCOME_SALES" }).campaigns[0];
    expect(c.buying_type).toBe("AUCTION");
    expect(c.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
    expect(c.budget_level).toBe("campaign");
    const t = getAdSets(seedManualPlan({ objective: "OUTCOME_SALES" }))[0].targeting;
    expect(t.advantage_audience).toBe(true);
    expect(t.age_min).toBe(18);
    expect(t.age_max).toBe(65);
  });

  // The whole point of the manual path: these are the calls the owner came to
  // make, so pre-filling them would answer their own question for them AND read
  // as complete on every surface that checks for a value.
  it("leaves every real decision empty", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES", product });
    expect(pd.daily_budget_cents).toBeNull();
    expect(pd.budget_cents).toBeNull();
    expect(pd.campaigns[0].budget_cents).toBeNull();
    expect(pd.schedule).toBeNull();
    expect(getAdSets(pd)[0].optimization_event).toBeNull();
    expect(getAdSets(pd)[0].targeting.countries).toEqual([]);
  });

  it("quotes no CPA bar — nothing has costed this campaign", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES", product });
    expect(pd.target_cpa_cents).toBeNull();
    expect(pd.break_even_cpa_cents).toBeNull();
    expect(pd.expected_cpa_cents).toBeNull();
  });

  it("writes no audit reasoning in Blot's voice — Blot did not reason about it", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES", product });
    expect(pd.audit.generated_by).toBe("manual_builder");
    expect(pd.audit.entries).toBeUndefined();
    expect(pd.decision_notes).toBeUndefined();
  });

  it("carries the product's economics — those are facts, not decisions", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES", product });
    expect(pd.product_focus.product_id).toBe(product.dbId);
    expect(pd.product_focus.landing_url).toBe("https://example.com/ellie");
    expect(pd.price_cents).toBe(4900);
    expect(pd.margin_percent).toBe(62);
  });

  it("names the campaign from the brand and product", () => {
    expect(seedManualPlan({ objective: "OUTCOME_SALES", product, brandName: "Ellie" }).campaign_name)
      .toBe("Ellie — Ellie Pad");
    expect(seedManualPlan({ objective: "OUTCOME_SALES" }).campaign_name).toBe("New campaign");
  });

  it("says the location is unset rather than defaulting to the US", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES" });
    expect(getAdSets(pd)[0].targeting.geo_unresolved).toBe(true);
    // …and no stored name, so the label follows the region once one is picked.
    expect(getAdSets(pd)[0].name).toBeUndefined();
  });

  it("picking a region CLEARS the unresolved flag — otherwise launch stays blocked", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_SALES" });
    const next = deepMergePlanData(pd, buildAdSetGeoUpdate(pd, 0, { type: "country", country: "US" }));
    const t = getAdSets(next)[0].targeting;
    expect(t.geo_unresolved).toBe(false);
    expect(t.countries).toEqual(["US"]);
  });

  it("reports exactly the gaps the builder will mark", () => {
    const r = buildCompleteness({ planData: seedManualPlan({ objective: "OUTCOME_SALES", product }) });
    expect(r.ok).toBe(false);
    expect(r.campaign.missing.map((m) => m.key).sort()).toEqual(["budget", "schedule"]);
    expect(r.adSets[0].missing.map((m) => m.key).sort()).toEqual(["ads", "geo", "optimization_event"]);
  });
});
