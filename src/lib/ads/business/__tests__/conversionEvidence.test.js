import { describe, it, expect } from "vitest";
import { pixelSignal, pastObjectives, reachAtBudget, observedDelivery } from "../conversionEvidence";

/** The real cached shape from loadPastMetaAdSets, with the objective now riding on it. */
const adSet = (over = {}) => ({
  campaign_objective: over.campaign_objective ?? "Sales",
  performance: {
    spend_cents: over.spend_cents ?? 50000,
    conversions: over.conversions ?? 20,
  },
});

describe("pixelSignal", () => {
  /**
   * ⚠️ Resolved volumes only, never raw event names. A live pixel fires
   * "Lead | Try Free" thirty times and not one is a lead — it fires on the
   * click. These counts have already been through the owner's own mapping.
   */
  it("separates money changing hands from details being collected", () => {
    expect(pixelSignal({ PURCHASE: 120, LEAD: 4 })).toEqual({
      purchases_28d_any_source: 120, leads_28d_any_source: 4, records_nothing: false,
    });
  });

  it("counts every signup-shaped event as a lead", () => {
    const s = pixelSignal({ LEAD: 3, COMPLETE_REGISTRATION: 5, SUBSCRIBE: 2 });
    expect(s.leads_28d_any_source).toBe(10);
    expect(s.purchases_28d_any_source).toBe(0);
  });

  /** A pixel that fires plenty and converts nothing needs opposite advice to a quiet one. */
  it("says plainly when nothing on the pixel is a conversion", () => {
    expect(pixelSignal({ PAGE_VIEW: 900 }).records_nothing).toBe(true);
  });

  it("reads an unreadable pixel as unknown rather than empty", () => {
    expect(pixelSignal(null)).toBeNull();
    expect(pixelSignal(undefined)).toBeNull();
  });
});

describe("pastObjectives", () => {
  /**
   * ⚠️ By the declared objective, not by what happened to convert. A leads
   * campaign that caught one stray purchase is still a leads campaign — that is
   * what the owner asked Meta to go and find.
   */
  it("groups their history by what each campaign asked Meta for", () => {
    const out = pastObjectives([
      adSet({ campaign_objective: "Leads", spend_cents: 34547, conversions: 1 }),
      adSet({ campaign_objective: "Leads", spend_cents: 2000, conversions: 3 }),
      adSet({ campaign_objective: "Sales", spend_cents: 10000, conversions: 8 }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ objective: "LEADS", ad_sets: 2, results: 4, spend_display: "$365.47" });
    expect(out[1].objective).toBe("SALES");
  });

  it("folds legacy Meta objective spellings into the Blot five", () => {
    expect(pastObjectives([adSet({ campaign_objective: "LEAD_GENERATION" })])[0].objective).toBe("LEADS");
    expect(pastObjectives([adSet({ campaign_objective: "OUTCOME_SALES" })])[0].objective).toBe("SALES");
  });

  it("ignores anything that never delivered", () => {
    expect(pastObjectives([adSet({ spend_cents: 0 })])).toEqual([]);
  });
});

/**
 * Recommending an objective and budget, then telling the owner in the very next
 * message that the budget they just agreed to is too low, reads as a reversal.
 * The reach at their budget has to be known when the objective is recommended.
 */
describe("sizing the objective to the budget they already named", () => {
  it("says how many results a week this budget buys at their own cost", () => {
    // $50/day × 7 = $350 a week. At $35 a lead that is 10 a week.
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: 5000 }))
      .toMatchObject({ weekly_results: 10, clears_learning: false });
  });

  it("clears the threshold once the volume is really there", () => {
    expect(reachAtBudget({ costPerResultCents: 500, dailyBudgetCents: 5000 }).clears_learning).toBe(true);
  });

  it("says what it would take to clear it", () => {
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: 5000 }).daily_to_clear_cents)
      .toBeGreaterThan(5000);
  });

  it("answers nothing when either half is unknown", () => {
    expect(reachAtBudget({ costPerResultCents: null, dailyBudgetCents: 5000 })).toBeNull();
    expect(reachAtBudget({ costPerResultCents: 3500, dailyBudgetCents: null })).toBeNull();
  });

  /** ⚠️ Their own numbers or none. Never a category estimate wearing their history. */
  it("prices each past objective from what it really cost them", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Leads", spend_cents: 35000, conversions: 10 })],
      "USD", 5000,
    );
    expect(out[0].cost_per_result_display).toBe("$35");
    expect(out[0].weekly_results_at_this_budget).toBe(10);
    expect(out[0].clears_learning).toBe(false);
  });

  it("reports no cost at all for an objective that never converted", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Traffic", spend_cents: 9000, conversions: 0 })],
      "USD", 5000,
    );
    expect(out[0].cost_per_result_display).toBeNull();
    expect(out[0]).not.toHaveProperty("clears_learning");
  });

  it("says nothing about reach when no budget is on record yet", () => {
    const out = pastObjectives(
      [adSet({ campaign_objective: "Leads", spend_cents: 35000, conversions: 10 })], "USD",
    );
    expect(out[0].cost_per_result_display).toBe("$35");
    expect(out[0]).not.toHaveProperty("weekly_results_at_this_budget");
  });
});

describe("observedDelivery", () => {
  const ran = (spend, impressions, clicks, conversions) => ({ performance: { spend_cents: spend, impressions, link_clicks: clicks, conversions } });

  /**
   * ⚠️ Totals, not an average of ratios. A $5 ad set and a $500 one weigh the same in a
   * mean of their CPMs, which reports a price this account never paid.
   */
  it("prices the account's own auction from its totals", () => {
    const d = observedDelivery([ran(30000, 20000, 200, 2), ran(1000, 5000, 25, 0)]);
    expect(d).toMatchObject({
      ad_sets: 2, impressions: 25000, link_clicks: 225,
      spend_display: "$310", cpm_display: "$12.40", ctr_pct: 0.9, cvr_pct: 0.89,
    });
  });

  /** Their own numbers or none: nothing served, nothing to say. */
  it("says nothing when nothing was served or spent", () => {
    expect(observedDelivery([])).toBeNull();
    expect(observedDelivery(null)).toBeNull();
    expect(observedDelivery([ran(0, 0, 0, 0)])).toBeNull();
    expect(observedDelivery([ran(5000, 0, 0, 0)])).toBeNull();
  });

  /** Conversions are the thin leg on a small account, and their absence can't erase the rest. */
  it("reports cost to be seen even when nothing converted", () => {
    expect(observedDelivery([ran(2000, 4000, 40, 0)])).toMatchObject({ cpm_display: "$5", ctr_pct: 1, cvr_pct: null });
  });
});
