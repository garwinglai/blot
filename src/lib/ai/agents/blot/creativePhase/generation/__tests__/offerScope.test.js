import { describe, it, expect } from "vitest";
import { renderOfferDirective } from "../buildAdPrompt";

const CHALLENGE = {
  type: "guarantee",
  description: "3-month challenge: if your ads don't earn back your subscription fee, we refund it",
};

describe("renderOfferDirective — which ads carry the deal", () => {
  it("reaches every ad when the offer is campaign-wide, which is the default", () => {
    for (const adIndex of [0, 1, 2]) {
      const out = renderOfferDirective({ offer: CHALLENGE, posture: "leads", adIndex });
      expect(out).toContain("3-month challenge");
    }
  });

  // ⚠️ THE LIVE FAILURE, 2026-08-18. The owner asked for three angles, the third
  // was the challenge, and it took the DESCRIPTION on all three ads and the
  // HEADLINE on the pain ad. The three-way test measured nothing.
  it("reaches ONLY its own ad when pinned, so the other angles stay a test", () => {
    const offer = { ...CHALLENGE, applies_to_ad_index: 2 };
    expect(renderOfferDirective({ offer, posture: "leads", adIndex: 0 })).toBeNull();
    expect(renderOfferDirective({ offer, posture: "leads", adIndex: 1 })).toBeNull();
    expect(renderOfferDirective({ offer, posture: "leads", adIndex: 2 })).toContain("3-month challenge");
  });

  it("tells the pinned ad it owns the deal alone", () => {
    const out = renderOfferDirective({
      offer: { ...CHALLENGE, applies_to_ad_index: 1 }, posture: "leads", adIndex: 1,
    });
    expect(out).toMatch(/pinned to THIS ad only/i);
    expect(out).toMatch(/must not mention it/i);
  });

  it("pins on ad 0, which a truthy check would have let through everywhere", () => {
    const offer = { ...CHALLENGE, applies_to_ad_index: 0 };
    expect(renderOfferDirective({ offer, posture: "leads", adIndex: 0 })).toContain("3-month challenge");
    expect(renderOfferDirective({ offer, posture: "leads", adIndex: 1 })).toBeNull();
  });

  it("ignores a non-integer pin rather than hiding the offer from every ad", () => {
    for (const pin of [null, undefined, "2", 1.5, NaN]) {
      const out = renderOfferDirective({
        offer: { ...CHALLENGE, applies_to_ad_index: pin }, posture: "leads", adIndex: 0,
      });
      expect(out).toContain("3-month challenge");
    }
  });

  it("still returns null when there is no offer at all", () => {
    expect(renderOfferDirective({ offer: null, posture: "leads", adIndex: 0 })).toBeNull();
    expect(renderOfferDirective({ offer: { description: "  " }, posture: "leads", adIndex: 0 })).toBeNull();
  });

  // The disclosure read `new_customers_only`, a field the schema never writes, so
  // it had never once fired on a real plan.
  it("discloses new-customers-only from the name the schema actually writes", () => {
    const out = renderOfferDirective({
      offer: { ...CHALLENGE, new_customer_only: true }, posture: "leads", adIndex: 0,
    });
    expect(out).toMatch(/NEW \/ first-time customers only/i);
  });

  it("still reads the legacy plural spelling on older plan rows", () => {
    const out = renderOfferDirective({
      offer: { ...CHALLENGE, new_customers_only: true }, posture: "leads", adIndex: 0,
    });
    expect(out).toMatch(/NEW \/ first-time customers only/i);
  });

  it("leads with the deal when the ad's own angle IS the offer", () => {
    const out = renderOfferDirective({
      offer: { ...CHALLENGE, applies_to_ad_index: 2 },
      posture: "leads", angleStrategy: "offer", adIndex: 2,
    });
    expect(out).toMatch(/lead the HOOK with the deal/i);
  });
});
