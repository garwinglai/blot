import { describe, it, expect } from "vitest";
import { buildChoicePrompt } from "../buildChoicePrompt";
import { buildAvailabilityManifest } from "../buildAvailabilityManifest";
import { precomputeStrategyIndependent } from "../precomputeStrategyIndependent";
import { legalOptionsFor } from "@/lib/ads/guardrails/legalOptions";

const CONTEXT = {
  business: {
    name: "Acme Candles",
    industry: "Home & Garden",
    business_model: "ecom_dtc",
    brand_kit: { voice: "warm, plain-spoken", value_props: ["hand-poured", "sustainable"], words_to_avoid: ["luxe"] },
    products: [{ name: "Blackthorn Candle", product_type: "physical", aov_cents: 4500, margin_pct: 55 }],
  },
};

function build(ctx = CONTEXT) {
  return buildChoicePrompt({
    manifest: buildAvailabilityManifest(ctx),
    menu: legalOptionsFor(),
    numbers: precomputeStrategyIndependent({ valuePerConversionCents: 4500, marginPercent: 55 }),
    contextSnapshot: ctx,
  });
}

describe("buildChoicePrompt", () => {
  it("grounds in THIS business — name, voice, value props, product", () => {
    const p = build();
    expect(p).toContain("Acme Candles");
    expect(p).toContain("warm, plain-spoken");
    expect(p).toContain("hand-poured");
    expect(p).toContain("Blackthorn Candle");
    expect(p).toContain("Home & Garden");
  });

  it("presents only legal objective/event options", () => {
    const p = build();
    expect(p).toContain("OUTCOME_SALES");
    expect(p).toContain("PURCHASE");
    expect(p).toContain("OUTCOME_LEADS");
    expect(p).not.toContain("OUTCOME_AWARENESS"); // not buildable yet → not offered
  });

  it("surfaces what's known vs missing for honest grounding", () => {
    const thin = { business: { name: "New Co" } };
    const p = build(thin);
    expect(p).toMatch(/Missing:.*product_economics/);
    expect(p).toMatch(/never invent the user's data/i);
  });

  it("shows precomputed economics but instructs no numeric output", () => {
    const p = build();
    expect(p).toContain("Break-even CPA");
    expect(p).toMatch(/do NOT restate or invent any numbers/i);
    expect(p).toMatch(/you have no field for them/i);
  });
});
