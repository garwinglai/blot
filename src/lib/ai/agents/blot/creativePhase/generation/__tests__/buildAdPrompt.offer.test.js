import { describe, it, expect } from "vitest";
import { buildAdPrompt, renderOfferDirective } from "../buildAdPrompt";

// The offer (P3) reached the brief + economics but never the ad copy — the
// promo showed on the plan and vanished from the ads. These lock the seam that
// carries plan_data.offer into the per-ad prompt.
const CTX = {
  business: { industry: "Pets & Animals" },
  brand: { value_props: [], words_to_avoid: [] },
  product: { title: "Ellie Pad" },
  voice_anchors: [],
  gaps: [],
};
const ANGLE = { label: "Looks like it belongs", angle_strategy: "identity", awareness_level: "solution_aware" };
const OFFER = { type: "discount_percent", description: "20% off sitewide", new_customers_only: false };

describe("buildAdPrompt — offer injection (P3 reaches the ad copy)", () => {
  it("injects the verbatim offer + GET_OFFER when the plan carries one", () => {
    const p = buildAdPrompt({ ctx: { ...CTX, plan: { objective: "SALES", offer: OFFER } }, angle: ANGLE, adIndex: 0 });
    expect(p).toMatch(/## Offer/);
    expect(p).toContain("20% off sitewide");
    expect(p).toContain("GET_OFFER");
    // The body stays angle-led — the offer lands at the close, it doesn't hijack the hook.
    expect(p).toMatch(/do NOT turn the hook into a discount shout/i);
  });

  it("omits the offer block entirely when the plan runs no offer", () => {
    const p = buildAdPrompt({ ctx: { ...CTX, plan: { objective: "SALES" } }, angle: ANGLE, adIndex: 0 });
    expect(p).not.toMatch(/## Offer/);
  });

  it("leads the hook with the deal when the angle_strategy IS offer", () => {
    const p = buildAdPrompt({
      ctx: { ...CTX, plan: { objective: "SALES", offer: OFFER } },
      angle: { ...ANGLE, angle_strategy: "offer" },
      adIndex: 0,
    });
    expect(p).toMatch(/lead the HOOK with the deal/i);
    expect(p).not.toMatch(/do NOT turn the hook into a discount shout/i);
  });

  it("flags new-customers-only so the copy stays honest", () => {
    const p = buildAdPrompt({
      ctx: { ...CTX, plan: { objective: "SALES", offer: { ...OFFER, new_customers_only: true } } },
      angle: ANGLE,
      adIndex: 0,
    });
    expect(p).toMatch(/NEW \/ first-time customers only/i);
  });
});

describe("renderOfferDirective — the offer directive helper", () => {
  const posture = { drives: "a purchase on the site" };

  it("returns null when there is no offer or the description is blank", () => {
    expect(renderOfferDirective({ offer: null, posture })).toBeNull();
    expect(renderOfferDirective({ offer: { description: "   " }, posture })).toBeNull();
    expect(renderOfferDirective({ offer: {}, posture })).toBeNull();
  });

  it("emits the verbatim description and a truthfulness guard", () => {
    const block = renderOfferDirective({ offer: OFFER, posture });
    expect(block).toContain("20% off sitewide");
    expect(block).toMatch(/Do NOT embellish/i);
  });
});
