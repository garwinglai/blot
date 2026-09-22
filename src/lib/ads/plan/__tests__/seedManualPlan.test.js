import { describe, it, expect } from "vitest";
import { seedManualPlan } from "../seedManualPlan";
import { buildCompleteness } from "../completeness";
import { isV5Plan } from "@/hooks/plan/planViewModel";
import { getAdSets } from "../adSetAccessors";
import { buildAdSetGeoUpdate } from "../adSetEditTransforms";
import { deepMergePlanData, buildObjectiveUpdate } from "../planEditTransforms";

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

  // The normal case. The objective is asked on the campaign page, where Blot is
  // reachable, so the draft is saved before it has one.
  it("starts with no objective, and reports it as the first thing missing", () => {
    const pd = seedManualPlan({ product });
    expect(pd.objective).toBeNull();
    expect(pd.campaigns[0].objective).toBeNull();
    const r = buildCompleteness({ planData: pd });
    expect(r.campaign.missing.map((m) => m.key)).toContain("objective");
  });

  /**
   * ⚠️ Two spellings, two homes. resolveOptimization compares the plan's
   * objective against the Blot form; push sends the campaign's, which is the
   * Meta form. Writing one string to both is how a Traffic plan pushes as link
   * clicks.
   */
  it("stores a given objective in the form each home expects", () => {
    const pd = seedManualPlan({ objective: "OUTCOME_LEADS" });
    expect(pd.objective).toBe("LEADS");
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

  // ⚠️ `id` on the product shape the API returns is the SHOPIFY id, not the row UUID. Falling back
  // to it would write a non-UUID into product_focus.product_id — which does not throw, it just
  // makes every later lookup resolve to nothing. A plan silently detached from its product is
  // worse than one that admits it has none.
  it("never falls back to the Shopify id when the row id is missing", () => {
    const pd = seedManualPlan({
      objective: "OUTCOME_SALES",
      product: { ...product, dbId: undefined, id: "gid://shopify/Product/789" },
    });
    expect(pd.product_focus.product_id).toBeNull();
  });

  it("names the campaign by objective and product, tagged as Blot's", () => {
    expect(seedManualPlan({ objective: "OUTCOME_SALES", product, brandName: "Ellie" }).campaign_name)
      .toBe("Sales | Ellie Pad [by Blot]");
    // No product linked: the business stands in, as on a Blot-built plan.
    expect(seedManualPlan({ objective: "OUTCOME_SALES", brandName: "Ellie" }).campaign_name)
      .toBe("Sales | Ellie [by Blot]");
    // The objective is normally picked later, so it is left out rather than guessed.
    expect(seedManualPlan({ product }).campaign_name).toBe("Ellie Pad [by Blot]");
    expect(seedManualPlan({}).campaign_name).toBe("New campaign [by Blot]");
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

  // The path a hand-built campaign actually takes now: saved blank, objective
  // answered on the page. It must close that gap and open no others — a picker
  // that also stamped a budget would answer a question nobody asked.
  it("answering the objective on the page fills that gap and only that gap", () => {
    const pd = seedManualPlan({ product });
    const next = deepMergePlanData(pd, buildObjectiveUpdate(pd, "OUTCOME_SALES"));
    expect(next.objective).toBe("SALES");
    expect(next.campaigns[0].objective).toBe("OUTCOME_SALES");
    const r = buildCompleteness({ planData: next });
    // The schedule is an ad set gap — Meta keeps the flight there. See scheduleSummary.
    expect(r.campaign.missing.map((m) => m.key).sort()).toEqual(["budget"]);
  });

  /**
   * ⚠️ A hand-built draft is saved before its objective is chosen, so it is named
   * "Ellie Pad [by Blot]" while every Blot-built campaign is named
   * "Sales | Ellie Pad [by Blot]" — the same convention with the first half
   * missing, in the header, the nav tree, the drafts list, and the name Meta is
   * given. Answering the objective is what completes it.
   */
  it("completes the campaign name when the objective is answered", () => {
    const pd = seedManualPlan({ product });
    expect(pd.campaign_name).toBe("Ellie Pad [by Blot]");
    const next = deepMergePlanData(pd, buildObjectiveUpdate(pd, "OUTCOME_SALES"));
    expect(next.campaign_name).toBe("Sales | Ellie Pad [by Blot]");
  });

  it("follows a later change of objective while the name is still the derived one", () => {
    const seeded = seedManualPlan({ product });
    const sales = deepMergePlanData(seeded, buildObjectiveUpdate(seeded, "OUTCOME_SALES"));
    const traffic = deepMergePlanData(sales, buildObjectiveUpdate(sales, "OUTCOME_TRAFFIC"));
    expect(traffic.campaign_name).toBe("Traffic | Ellie Pad [by Blot]");
  });

  // The guard that makes the above safe: anything the owner typed is theirs.
  it("never overwrites a name the owner typed", () => {
    const pd = { ...seedManualPlan({ product }), campaign_name: "Spring push" };
    expect("campaign_name" in buildObjectiveUpdate(pd, "OUTCOME_SALES")).toBe(false);
  });

  it("leaves the name alone when there is no product to rebuild it from", () => {
    // Named off the business, which plan_data does not record — so there is
    // nothing to compare the stored name against, and guessing would be a rename.
    const pd = seedManualPlan({ brandName: "Ellie" });
    expect(pd.campaign_name).toBe("Ellie [by Blot]");
    expect("campaign_name" in buildObjectiveUpdate(pd, "OUTCOME_SALES")).toBe(false);
  });

  it("reports exactly the gaps the builder will mark", () => {
    const r = buildCompleteness({ planData: seedManualPlan({ objective: "OUTCOME_SALES", product }) });
    expect(r.ok).toBe(false);
    expect(r.campaign.missing.map((m) => m.key).sort()).toEqual(["budget"]);
    expect(r.adSets[0].missing.map((m) => m.key).sort()).toEqual(["ads", "geo", "optimization_event", "schedule"]);
  });
});
