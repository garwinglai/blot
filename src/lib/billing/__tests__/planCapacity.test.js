/**
 * The pricing card's numbers are a PROMISE about one month, spent from ONE pool.
 * So what is pinned here is that the campaigns and the ads together still fit
 * inside the grant, with slack left at what an ad really costs.
 *
 * Rebuilt with the 2026-10-05 repricing: the card states campaigns outright
 * (PLANS[].liveCampaigns), reserves each one's month first, and estimates ads
 * from the rest. See planCapacity.js for the unit costs.
 */

import { describe, it, expect } from "vitest";
import {
  planCapacity,
  capacityCreditCost,
  capacityMultipleLabel,
  UNIT_COST,
  MEASURED_AD_COST,
} from "../planCapacity";
import { PLANS, PAID_PLAN_IDS } from "../creditConfig";

describe("planCapacity fits the grant it is quoting", () => {
  for (const planId of PAID_PLAN_IDS) {
    it(`${planId}: the whole quoted month costs no more than the month's credits`, () => {
      expect(capacityCreditCost(planId)).toBeLessThanOrEqual(PLANS[planId].monthlyGrant);
    });

    // The slack is in the per-ad budget (30 against 24 measured), not in the
    // total. At what an ad really costs, the quoted month must leave room, and it
    // must not be so timid the card undersells the plan.
    it(`${planId}: leaves real slack at the measured ad cost`, () => {
      const cap = planCapacity(planId);
      const real = cap.campaigns * UNIT_COST.campaignMonth + cap.adImages * MEASURED_AD_COST;
      const used = real / PLANS[planId].monthlyGrant;
      expect(used).toBeLessThan(0.97);
      expect(used).toBeGreaterThan(0.7);
    });
  }

  // The numbers the pricing decision was made on. If a grant or unit cost moves
  // one, the card starts making a claim nobody decided on, so fail loudly.
  it("backs the counts the repricing was decided on", () => {
    expect(planCapacity("light")).toEqual({ campaigns: 1, adImages: 30 });
    expect(planCapacity("pro")).toEqual({ campaigns: 3, adImages: 80 });
  });

  // A buyer who works out that two Light subscriptions beat one Pro has found a
  // real hole, so Pro has to be better value, not just bigger.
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

  it("the dearer plan quotes more of everything", () => {
    const [cheap, dear] = PAID_PLAN_IDS;
    const a = planCapacity(cheap);
    const b = planCapacity(dear);
    for (const unit of Object.keys(a)) expect(b[unit], unit).toBeGreaterThan(a[unit]);
  });

  // The featured card's badge is derived from the ad ratio, so it must follow
  // the numbers rather than overstate them. 80 against 30 is 2.67x.
  it("the featured badge matches the ad ratio it claims", () => {
    const [cheap, dear] = PAID_PLAN_IDS;
    const ratio = planCapacity(dear).adImages / planCapacity(cheap).adImages;
    expect(ratio).toBeGreaterThan(2);
    expect(ratio).toBeLessThan(3);
    expect(capacityMultipleLabel(dear, cheap)).toBe("More than double the ads");
  });
});
