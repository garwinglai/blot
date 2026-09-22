import { describe, it, expect } from "vitest";
import { resultValueLevers } from "../resultValueLevers";

/**
 * Owner's rule (2026-09-21): Blot does not guess a close rate or a lifetime value. It used to — a
 * cited signup-to-paid rate times ONE billing period of a subscription — and live plan 2e25b242 came
 * out claiming $11.06 a lead, stamped `weak`, and built anyway. Its own band admitted the problem:
 * "No lifetime value set, so this uses one billing period. Real break-even is higher."
 *
 * Every fixture is Blot's real product: $59/month at 75% margin, a $61.70 goal per trial signup.
 */
const BASE = { goalCostPerResultCents: 6170, pricePerSaleCents: 5900, marginPct: 75, resultBasis: "lead" };

describe("resultValueLevers", () => {
  it("states the whole constraint as one number when nobody has said anything", () => {
    const r = resultValueLevers(BASE);
    expect(r.known).toBe(false);
    expect(r.missing).toEqual(["close_rate", "periods_retained"]);
    expect(r.gross_per_sale_per_period_cents).toBe(4425); // $59 x 75%
    // $61.70 / $44.25 — the product of the conversion rate and the periods retained.
    expect(r.required_multiple).toBe(1.39);
    expect(r.example).toEqual({ if_close_rate_pct: 25, then_periods_needed: 5.56 });
    // The assumption-free version of the same constraint, from the RAW ratio: $61.70 / $44.25.
    // Over 100% means one period can never cover it however many convert — they must also stay.
    expect(r.close_rate_to_clear_in_one_period_pct).toBe(139.44);
    // ⚠️ null, NOT false. An unpriced campaign has not failed a test, it has not taken one, and
    // reporting it as unprofitable is what shipped a `weak` verdict on nothing.
    expect(r.clears_break_even).toBeNull();
    expect(r.break_even_per_result_cents).toBeNull();
  });

  it("names every lever once the owner gives real numbers", () => {
    const r = resultValueLevers({ ...BASE, closeRatePct: 25, periods: 3 });
    expect(r.known).toBe(true);
    expect(r.break_even_per_result_cents).toBe(3319); // $44.25 x 25% x 3
    expect(r.clears_break_even).toBe(false);
    // ⚠️ RAISING THE PRICE IS A LEVER BLOT COULD NOT PREVIOUSLY NAME, and on a campaign that cannot
    // work at the current price it is often the only one that is not "spend less".
    expect(r.required_price_cents).toBe(10969);
    expect(r.required_close_rate_pct).toBe(46.48);
    expect(r.required_periods).toBe(5.58);
  });

  /**
   * ⚠️ A FRACTIONAL PERIOD IS NOT A SENTENCE YOU CAN SAY TO AN OWNER. Found on live plan f816ed6e:
   * a $63.64 goal against $990 of gross profit per sale needs a multiple of 0.06, which came out as
   * "at 25% converting → 0.24 periods" — arithmetically right and unreadable. On a high-ticket offer
   * the honest sentence is that it clears inside the first period, and the assumption-free number is
   * the share that has to convert for one period alone to cover the result.
   */
  it("says a high-ticket offer clears in the first period, not in a fraction of one", () => {
    const highTicket = resultValueLevers({ goalCostPerResultCents: 6364, pricePerSaleCents: 132000, marginPct: 75, resultBasis: "lead" });
    expect(highTicket.gross_per_sale_per_period_cents).toBe(99000);
    expect(highTicket.required_multiple).toBe(0.06);
    // ⚠️ 6.4%, not "0.24 periods" — and it assumes nothing at all.
    expect(highTicket.close_rate_to_clear_in_one_period_pct).toBe(6.43);
    expect(highTicket.example).toEqual({ if_close_rate_pct: 25, clears_in_first_period: true });
    expect(highTicket.example.then_periods_needed).toBeUndefined();
  });

  it("still gives a periods figure when one period genuinely is not enough", () => {
    // The boundary: a multiple above the illustrative 25% needs more than one period, so the
    // periods figure is the useful one and survives.
    const r = resultValueLevers({ ...BASE, goalCostPerResultCents: 2000 }); // $20 goal, $44.25 gross
    expect(r.required_multiple).toBe(0.45);
    expect(r.example).toEqual({ if_close_rate_pct: 25, then_periods_needed: 1.8 });
  });

  it("clears when the numbers actually support the goal", () => {
    const r = resultValueLevers({ ...BASE, closeRatePct: 25, periods: 6 });
    expect(r.break_even_per_result_cents).toBe(6638);
    expect(r.clears_break_even).toBe(true);
    // Nothing to solve for — the example only exists to carry an unknown.
    expect(r.example).toBeNull();
  });

  it("has nothing to solve when the result IS the sale, or there is no sale at all", () => {
    // On SALES there is no conversion chain between the result and the money.
    expect(resultValueLevers({ ...BASE, resultBasis: "sale" })).toBeNull();
    expect(resultValueLevers({ ...BASE, resultBasis: "none" })).toBeNull();
  });

  it("says what is missing rather than inventing an equation", () => {
    // No goal → nothing to test against.
    expect(resultValueLevers({ ...BASE, goalCostPerResultCents: null })).toBeNull();
    // No price or margin is a missing PRODUCT RECORD, not an answer only the owner has, so it is
    // reported differently from a missing close rate.
    const noPrice = resultValueLevers({ ...BASE, pricePerSaleCents: null });
    expect(noPrice.known).toBe(false);
    expect(noPrice.missing).toEqual(["price_or_margin"]);
    expect(resultValueLevers({ ...BASE, marginPct: 0 }).missing).toEqual(["price_or_margin"]);
  });

  it("treats an out-of-range rate as unstated rather than clamping it", () => {
    // A 120% close rate is a data error, and silently clamping it to 100 would produce a
    // confident break-even from a number nobody could have meant.
    expect(resultValueLevers({ ...BASE, closeRatePct: 120, periods: 3 }).known).toBe(false);
  });
});
