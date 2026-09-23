/**
 * What a discount costs, and the live campaign that was priced as though it cost nothing.
 *
 * ⚠️ 2026-09-23. The owner typed "20% off". It was recorded, it reached both ads and the
 * plan, and `margin_impact_pct_points` came back null — so the shared economics helper
 * passed the base numbers through and break-even stayed $44.25. Blot told the owner a
 * signup had to become "roughly 2.1 months" of subscription to pay for itself. On the
 * offer it was advertising, the answer is 2.9 months.
 */
import { describe, it, expect } from "vitest";
import { discountImpact, discountIsDerivable } from "../discountImpact";
import { applyOfferToEconomics } from "../applyOfferEconomics";

const BLOT = { aovCents: 5900, marginPct: 75 };
const offer = (over = {}) => ({ type: "discount_percent", description: "20% off", margin_impact_pct_points: null, aov_impact_pct: null, ...over });

describe("what money off actually costs", () => {
  /**
   * ⚠️ THE COST DOES NOT MOVE WITH THE DISCOUNT, which is the trap in doing this by eye.
   *   before  $59.00 - $14.75 = $44.25 profit, 75.00% margin
   *   after   $47.20 - $14.75 = $32.45 profit, 68.75% margin
   * The revenue falls 20%; the margin falls 6.25 POINTS, not 20.
   */
  it("prices the live campaign the way the live campaign was not", () => {
    expect(discountImpact({ offer: offer(), ...BLOT })).toEqual({
      aov_impact_pct: -20,
      margin_impact_pct_points: 6.25,
    });
  });

  it("carries that through to break-even, which is the number the owner was told", () => {
    const out = applyOfferToEconomics({ ...BLOT, offer: offer() });
    expect(out.applied).toBe(true);
    expect(out.derived_from_discount).toBe(true);
    // Break-even per sale is aov x margin, the way priceCampaign computes it.
    expect(Math.round(out.aov_cents * (out.margin_pct / 100))).toBe(3245);
    // What it was before this fix, and what Blot quoted while advertising 20% off.
    expect(Math.round(out.base_aov_cents * (out.base_margin_pct / 100))).toBe(4425);
  });

  it("reads money off the same way", () => {
    // $10 off $59 at 75%: $49 revenue less the same $14.75 cost = $34.25, a 69.90% margin.
    const out = discountImpact({ offer: offer({ type: "discount_fixed", description: "$10 off" }), ...BLOT });
    expect(out.aov_impact_pct).toBe(-16.95);
    expect(out.margin_impact_pct_points).toBe(5.1);
  });

  /**
   * ⚠️ A FIGURE SOMEBODY CONFIRMED ALWAYS WINS. This fills a hole; it does not get a vote
   * against the owner. A discount whose real cost is higher than the arithmetic — because
   * of shipping, or because the discounted units cost more to serve — is exactly the case
   * the field exists for.
   */
  it("never overrides an impact that was actually supplied", () => {
    const out = applyOfferToEconomics({ ...BLOT, offer: offer({ margin_impact_pct_points: 30, aov_impact_pct: -20 }) });
    expect(out.margin_pct).toBe(45);
    expect(out.derived_from_discount).toBe(false);
  });
});

describe("what it refuses to guess at", () => {
  /**
   * ⚠️ WHAT A BUNDLE OR A GUARANTEE COSTS IS A JUDGMENT ONLY THE BUSINESS CAN MAKE, and
   * guessing it would reprice the campaign on a number nobody stands behind. These stay
   * null, stay flagged, and stay the owner's to answer.
   */
  it("leaves the offers whose cost is a business judgment alone", () => {
    for (const type of ["bundle", "guarantee", "lead_magnet", "free_shipping_threshold", "subscribe_and_save"]) {
      expect(discountIsDerivable(offer({ type, description: "Free tote with every order" })), type).toBe(false);
    }
  });

  it("needs a number it can actually read", () => {
    expect(discountIsDerivable(offer({ description: "money off this week" }))).toBe(false);
    expect(discountIsDerivable(offer({ type: "discount_fixed", description: "a tenner off" }))).toBe(false);
    expect(discountIsDerivable(offer({ description: "100% off" }))).toBe(false);
  });

  it("needs economics to apply it to", () => {
    expect(discountImpact({ offer: offer(), aovCents: null, marginPct: 75 })).toBeNull();
    expect(discountImpact({ offer: offer(), aovCents: 5900, marginPct: null })).toBeNull();
    expect(discountImpact({ offer: null, ...BLOT })).toBeNull();
  });

  // Giving away more than the product earns is a real answer the guardrail downstream
  // exists to flag, not an error here: margin goes to zero, never below it.
  it("lets a discount eat the whole margin without inverting it", () => {
    const out = applyOfferToEconomics({ ...BLOT, offer: offer({ description: "90% off" }) });
    expect(out.margin_pct).toBe(0);
  });
});
