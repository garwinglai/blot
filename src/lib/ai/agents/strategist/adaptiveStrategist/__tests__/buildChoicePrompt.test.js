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
    expect(p).toContain("OUTCOME_AWARENESS"); // upper-funnel objectives now buildable + offered
    expect(p).not.toContain("OUTCOME_APP_PROMOTION"); // app stays blocked → not offered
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

  it("injects the strategy principles (Phase 6) as judgment, not a template", () => {
    const p = build();
    // The codified strategy knowledge now lives in context, not engine constants.
    expect(p).toMatch(/Creative diversity is the primary performance lever/i);
    expect(p).toMatch(/Default to broad/i);
    expect(p).toMatch(/Cold start/i);
    expect(p).toMatch(/Schwartz/i);
    // The structural (Andromeda) guidance now comes from the dated metaGuidance
    // module, so the prompt carries a freshness stamp Blot grounds on.
    expect(p).toMatch(/Meta structural guidance \(Advantage\+\/Andromeda\)/);
    expect(p).toMatch(/reviewed 2026-07-15/);
    // Framed as posture, with the anti-template guard intact.
    expect(p).toMatch(/posture, not rules to recite/i);
    expect(p).toMatch(/a competitor could run verbatim is a failed angle/i);
  });

  it("renders the user's explicit objective ask + goal when statedIntent is present", () => {
    const p = buildChoicePrompt({
      manifest: buildAvailabilityManifest(CONTEXT),
      menu: legalOptionsFor(),
      numbers: precomputeStrategyIndependent({ valuePerConversionCents: 4500, marginPercent: 55 }),
      contextSnapshot: CONTEXT,
      statedIntent: { objective: "OUTCOME_TRAFFIC", goal: "get more people reading our blog" },
    });
    expect(p).toMatch(/##\s*What the user asked for/i); // the rendered section header
    expect(p).toContain("OUTCOME_TRAFFIC");
    expect(p).toContain("get more people reading our blog");
    // The honor-but-advise principle must be present so the ask is actionable.
    expect(p).toMatch(/Honor the user's explicit request/i);
    expect(p).toMatch(/objective_advisory/);
  });

  it("omits the stated-request section entirely when no objective was stated (default)", () => {
    const p = build(); // no statedIntent
    expect(p).not.toMatch(/##\s*What the user asked for/i); // section header absent
  });
});
