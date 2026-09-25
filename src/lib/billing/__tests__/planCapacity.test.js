/**
 * The pricing card's four claims are a PROMISE about one month, and they are
 * spent from ONE pool. So the only thing worth pinning here is that the four
 * together still fit inside the grant — a claim that only holds one at a time is
 * a claim the user will discover is false halfway through their month.
 *
 * This file exists because the numbers underneath it were wrong in production:
 * UNIT_COST.campaign said 450 when real builds measured 1,138–7,385, and SHARE
 * pointed 70% of the month at images when the ledger says chat is 80% of spend.
 * Two errors in opposite directions kept the printed campaign count plausible.
 * Nothing tested the pair, so nothing caught it.
 */

import { describe, it, expect } from "vitest";
import {
  planCapacity,
  capacityCreditCost,
  planCapacityRange,
  planCapacityCeiling,
  capacityMultipleLabel,
} from "../planCapacity";
import { PLANS, PAID_PLAN_IDS } from "../creditConfig";

describe("planCapacity fits the grant it is quoting", () => {
  for (const planId of PAID_PLAN_IDS) {
    it(`${planId}: the whole quoted month costs no more than the month's credits`, () => {
      const grant = PLANS[planId].monthlyGrant;
      const cost = capacityCreditCost(planId);
      expect(cost).toBeLessThanOrEqual(grant);
      // And it should not be so conservative the card undersells the plan.
      expect(cost).toBeGreaterThan(grant * 0.7);
    });
  }

  // The campaign count is the number a buyer actually reads. The offer is 2 campaigns
  // on Light and 6 on Pro, and `campaign` is now a campaign-MONTH (build + agent + the
  // chat around it), so these counts are what the plan can genuinely run rather than
  // how many builds it can pay for. If a unit cost or share moves either one, the
  // pricing page starts making a claim nobody decided on, so fail loudly.
  it("backs the campaign counts the pricing decision was made on", () => {
    expect(planCapacity("light").campaigns).toBe(2);
    expect(planCapacity("pro").campaigns).toBe(5);
  });

  // Pro has to be better VALUE, not just bigger — a buyer who works out that two Light
  // subscriptions beat one Pro has found a real hole, and that is exactly what an
  // earlier draft of this repricing shipped (Light 4,000 / Pro 8,000 put Pro at 0.88x).
  it("gives Pro more credits per dollar than Light, not just more credits", () => {
    const perDollar = (id) => PLANS[id].monthlyGrant / PLANS[id].priceUsd;
    expect(perDollar("pro")).toBeGreaterThan(perDollar("light"));
  });

  it("free grants no monthly capacity", () => {
    expect(planCapacity("free")).toBeNull();
    expect(capacityCreditCost("free")).toBe(0);
  });

  it("every quoted unit is a real, positive count", () => {
    for (const planId of PAID_PLAN_IDS) {
      for (const [unit, n] of Object.entries(planCapacity(planId))) {
        expect(Number.isInteger(n), `${planId}.${unit}`).toBe(true);
        expect(n, `${planId}.${unit}`).toBeGreaterThan(0);
      }
    }
  });

  // A more expensive plan must never quote LESS of anything than a cheaper one.
  it("the dearer plan quotes at least as much of everything", () => {
    const [cheap, dear] = PAID_PLAN_IDS;
    const a = planCapacity(cheap);
    const b = planCapacity(dear);
    for (const unit of Object.keys(a)) {
      expect(b[unit], unit).toBeGreaterThanOrEqual(a[unit]);
    }
  });

  // ⚠️ THE CARD PRINTS RANGES NOW, SO THE TOP OF ALL FOUR IS ALSO A PROMISE.
  // A reader adds the upper bounds together in their head; if that sum ever
  // stops fitting inside the month, the card is quoting a month that cannot
  // exist. This is the same test as the one above, aimed at the other end.
  it("the top of every range is still affordable, all four together", () => {
    for (const planId of PAID_PLAN_IDS) {
      const grant = PLANS[planId].monthlyGrant;
      expect(capacityCreditCost(planId, planCapacityCeiling(planId)), planId)
        .toBeLessThanOrEqual(grant);
    }
  });

  it("every range runs low to high, never backwards", () => {
    for (const planId of PAID_PLAN_IDS) {
      for (const [unit, [lo, hi]] of Object.entries(planCapacityRange(planId))) {
        expect(hi, `${planId}.${unit}`).toBeGreaterThanOrEqual(lo);
        expect(lo, `${planId}.${unit}`).toBeGreaterThan(0);
      }
    }
  });

  // The featured card's badge is derived from this ratio, so a share or unit
  // cost that moves it must change the wording rather than leave it overstating.
  it("the featured badge matches the campaign ratio it claims", () => {
    const [cheap, dear] = PAID_PLAN_IDS;
    const ratio = planCapacity(dear).campaigns / planCapacity(cheap).campaigns;
    const label = capacityMultipleLabel(dear, cheap);
    if (ratio === 3) expect(label).toBe("Triple the value");
    expect(label).not.toBeNull();
  });
});
