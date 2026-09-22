import { describe, it, expect } from "vitest";
import { valuePerResult, resultBasisFor, whyValueUnknown, RESULT_BASIS } from "../valuePerResult";

/**
 * A result is only worth the unit price when it is a sale. A lead or an install is
 * worth the sale times the rate it closes, and an attention campaign has no revenue.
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

  /** An unknown objective must not default to revenue. */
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

  /** 8 leads at $59 with a 25% close rate are worth $118, not $472. */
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

  it("values a lead off the owner's own close rate", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900, closeRatePct: 40 });
    expect(v.cents).toBe(2360);
    expect(v.source).toBe("owner_close_rate");
  });

  /**
   * ⚠️ THERE IS NO BENCHMARK FALLBACK, AND A CALLER CANNOT REINTRODUCE ONE. This used to
   * resolve $14.75 a lead off a cited 25% rate and report `known: true`. Owner's rule
   * (2026-09-21): no guessed close rates or lifetime values. The extra key is ignored rather
   * than honoured, which is the behaviour that matters — a stale caller still passing one
   * gets an honest unknown, not a quiet guess.
   */
  it("ignores a cited industry rate entirely", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900, benchmarkCloseRatePct: 25 });
    expect(v).toEqual({ cents: null, basis: "lead", source: null, known: false });
  });

  /** Unknown is a valid answer, and it stops the guess. */
  it("says it does not know a lead's worth rather than pricing it as a sale", () => {
    const v = valuePerResult({ objective: "LEADS", aovCents: 5900 });
    expect(v).toEqual({ cents: null, basis: "lead", source: null, known: false });
  });

  it("treats an install the same way as a lead", () => {
    expect(valuePerResult({ objective: "APP_INSTALLS", aovCents: 5900 }).known).toBe(false);
    expect(valuePerResult({ objective: "APP_INSTALLS", aovCents: 5900, closeRatePct: 10 }).cents).toBe(590);
  });

  /** A click is never priced at the product's AOV. That grades reach against a sale bar. */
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
