import { describe, it, expect } from "vitest";
import { valuePerResult, resultBasisFor, whyValueUnknown, RESULT_BASIS } from "../valuePerResult";

/**
 * ⚠️ THE BUG THIS FILE EXISTS FOR. A LEADS campaign for a $59/month product
 * projected 8 signups and booked them as $473 of revenue, because
 * computeProfitabilityCheck has always done `revenue = conversions × aov` with
 * no branch on what the campaign optimises for. The plan's own band catalog
 * carried signup_to_paid at 25% from two cited sources.
 */
describe("resultBasisFor", () => {
  it("knows a sale is a sale", () => {
    expect(resultBasisFor("SALES")).toBe(RESULT_BASIS.SALE);
    expect(resultBasisFor("OUTCOME_SALES")).toBe(RESULT_BASIS.SALE);
  });

  it("knows a lead and an install are steps toward a customer, not customers", () => {
    expect(resultBasisFor("LEADS")).toBe(RESULT_BASIS.LEAD);
    expect(resultBasisFor("APP_INSTALLS")).toBe(RESULT_BASIS.INSTALL);
  });

  it("knows an upper-funnel campaign buys attention, not sales", () => {
    for (const o of ["TRAFFIC", "AWARENESS", "ENGAGEMENT"]) {
      expect(resultBasisFor(o)).toBe(RESULT_BASIS.NONE);
    }
  });

  /** The default that produced the bug was "assume revenue". */
  it("does not quietly treat an unrecognised objective as a sale", () => {
    expect(resultBasisFor("SOMETHING_NEW")).toBe(RESULT_BASIS.NONE);
    expect(resultBasisFor(null)).toBe(RESULT_BASIS.NONE);
  });
});

describe("valuePerResult", () => {
  it("values a sale at the unit price", () => {
    expect(valuePerResult({ objective: "SALES", aovCents: 5900 }))
      .toEqual({ cents: 5900, basis: "sale", source: "unit_price", known: true });
  });

  it("cannot value a sale with no price on file", () => {
    expect(valuePerResult({ objective: "SALES" }).known).toBe(false);
  });

  /** ⚠️ THE FIX. 8 leads at $59 was $473; at a 25% close rate it is $118. */
  it("values a lead at the sale times the rate it closes", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900, closeRatePct: 25 });
    expect(v).toEqual({ cents: 1475, basis: "lead", source: "owner_close_rate", known: true });
  });

  it("takes the owner's own lead value over anything derived", () => {
    const v = valuePerResult({
      objective: "LEADS", aovCents: 5900, closeRatePct: 25, leadValueCents: 3000,
    });
    expect(v.cents).toBe(3000);
    expect(v.source).toBe("owner_lead_value");
  });

  it("prefers the owner's close rate to a cited one", () => {
    const v = valuePerResult({
      objective: "LEADS", aovCents: 5900, closeRatePct: 40, benchmarkCloseRatePct: 25,
    });
    expect(v.cents).toBe(2360);
    expect(v.source).toBe("owner_close_rate");
  });

  /**
   * ⚠️ USABLE, AND LABELLED. Far better than assuming every lead pays in full,
   * far worse than asking — so the source rides along and Blot can ask for theirs.
   */
  it("falls back to a cited rate and says that is what it did", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900, benchmarkCloseRatePct: 25 });
    expect(v.cents).toBe(1475);
    expect(v.source).toBe("benchmark_close_rate");
  });

  /** ⚠️ UNKNOWN IS AN ANSWER, and it is the one that stops the guess. */
  it("says it does not know a lead's worth rather than pricing it as a sale", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900 });
    expect(v).toEqual({ cents: null, basis: "lead", source: null, known: false });
  });

  it("treats an install the same way as a lead", () => {
    expect(valuePerResult({ objective: "APP_INSTALLS", aovCents: 5900 }).known).toBe(false);
    expect(valuePerResult({ objective: "APP_INSTALLS", aovCents: 5900, closeRatePct: 10 }).cents).toBe(590);
  });

  /**
   * ⚠️ NEVER PRICE A CLICK AT THE PRODUCT'S AOV. That is grading reach against a
   * sale bar, the exact thing planSummary already refuses to do.
   */
  it("refuses to invent revenue for a campaign that buys attention", () => {
    const v = valuePerResult({ objective: "TRAFFIC", aovCents: 5900, closeRatePct: 25 });
    expect(v).toEqual({ cents: null, basis: "none", source: null, known: false });
  });

  it("ignores a close rate that is not a rate", () => {
    expect(valuePerResult({ objective: "LEADS", aovCents: 5900, closeRatePct: 250 }).known).toBe(false);
    expect(valuePerResult({ objective: "LEADS", aovCents: 5900, closeRatePct: 0 }).known).toBe(false);
    expect(valuePerResult({ objective: "LEADS", aovCents: 5900, closeRatePct: -5 }).known).toBe(false);
  });
});

describe("whyValueUnknown", () => {
  it("says nothing when the value is known", () => {
    expect(whyValueUnknown(valuePerResult({ objective: "SALES", aovCents: 5900 }))).toBeNull();
  });

  /** Written as the question an owner can answer, not the field that is null. */
  it("asks the question that would make the projection real", () => {
    const why = whyValueUnknown(valuePerResult({ objective: "LEADS", aovCents: 5900 }));
    expect(why).toMatch(/become paying customers/i);
    expect(why).toMatch(/cost per lead/i);
    expect(why).not.toMatch(/null|undefined|cents/i);
  });

  it("explains that an attention campaign has no revenue to project", () => {
    const why = whyValueUnknown(valuePerResult({ objective: "TRAFFIC", aovCents: 5900 }));
    expect(why).toMatch(/cost per result/i);
  });
});
