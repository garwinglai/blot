import { describe, it, expect, afterEach } from "vitest";
import { buildSimpleCreativePrompt } from "../buildSimpleCreativePrompt";

describe("buildSimpleCreativePrompt — lean prompt flag", () => {
  afterEach(() => {
    delete process.env.LEAN_PROMPT_ENABLED;
  });

  it("swaps in a smaller creative prompt than the full fallback", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimpleCreativePrompt({});
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimpleCreativePrompt({});
    expect(lean.length).toBeLessThan(full.length);
  });

  it("preserves the load-bearing creative-phase behavior in the lean prompt", () => {
    process.env.LEAN_PROMPT_ENABLED = "true";
    const lean = buildSimpleCreativePrompt({});
    // image-first, the angle-count ceilings, diversity, consent-gated lock,
    // one-at-a-time build with a review pause, the fill-the-rest bulk yes.
    expect(lean).toContain("IMAGE-FIRST");
    expect(lean).toContain("DECIDE HOW MANY ANGLES");
    expect(lean).toContain("DIVERSITY IS LOAD-BEARING");
    expect(lean).toContain("LOCK ONLY WITH EXPLICIT AGREEMENT");
    expect(lean).toContain("PAUSE AFTER EACH COMMIT");
    expect(lean).toContain("generate_remaining_creatives");
    // uses the lean voice, not the full one
    expect(lean).toContain("embedded operator");
  });

  it("uses the full creative prompt when the flag is forced off", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    const full = buildSimpleCreativePrompt({});
    expect(full).toContain("TAKE STOCK, IMAGE-FIRST");
  });

  it("reminds Blot to pass the exact hook at lock time (root-cause of the hook leak)", () => {
    process.env.LEAN_PROMPT_ENABLED = "false";
    expect(buildSimpleCreativePrompt({})).toMatch(/PASS THE HOOK/);
    process.env.LEAN_PROMPT_ENABLED = "true";
    expect(buildSimpleCreativePrompt({})).toMatch(/PASS THE HOOK/);
  });
});

describe("buildSimpleCreativePrompt — offer surfaced to the angle-proposal step", () => {
  it("states the confirmed offer as a live fact so an offer-led angle is unlocked", () => {
    const p = buildSimpleCreativePrompt({
      creativePhase: {
        planSummary: {
          product: "Ellie Pad",
          objective: "SALES",
          offer: { type: "discount_percent", description: "20% off sitewide", new_customers_only: false },
        },
      },
    });
    expect(p).toContain('Offer: "20% off sitewide"');
    expect(p).toMatch(/REAL promotion is running/i);
    expect(p).toMatch(/offer-led angle/i);
  });

  it("notes new-customers-only so the proposed copy stays honest", () => {
    const p = buildSimpleCreativePrompt({
      creativePhase: {
        planSummary: {
          product: "Ellie Pad",
          offer: { description: "20% off your first order", new_customers_only: true },
        },
      },
    });
    expect(p).toMatch(/new customers only/i);
  });

  it("adds no offer line when the campaign runs full price", () => {
    const p = buildSimpleCreativePrompt({
      creativePhase: { planSummary: { product: "Ellie Pad", objective: "SALES" } },
    });
    expect(p).not.toMatch(/^Offer:/m);
  });
});
