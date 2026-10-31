import { describe, it, expect } from "vitest";
import { buildSimpleCreativePrompt } from "../buildSimpleCreativePrompt";

describe("buildSimpleCreativePrompt — creative-phase behavior", () => {
  it("carries the load-bearing creative-phase behavior", () => {
    const prompt = buildSimpleCreativePrompt({});
    // image-first, the angle-count ceilings, diversity, consent-gated lock,
    // one-at-a-time build with a review pause, the fill-the-rest bulk yes.
    expect(prompt).toContain("IMAGE-FIRST");
    expect(prompt).toContain("DECIDE HOW MANY ANGLES");
    expect(prompt).toContain("DIVERSITY IS LOAD-BEARING");
    expect(prompt).toContain("LOCK ONLY WITH EXPLICIT AGREEMENT");
    expect(prompt).toContain("EVERY AD BUILDS IN THE EDITOR");
    expect(prompt).not.toContain("generate_creative");
    expect(prompt).toContain("make_ads with action draft_rest");
    // opens with Blot's one prompt
    expect(prompt).toContain("working inside this owner's business");
  });

  it("reminds Blot to pass the exact hook at lock time (root-cause of the hook leak)", () => {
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
          offer: { description: "20% off your first order", new_customer_only: true },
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

describe("buildSimpleCreativePrompt — who carries the offer", () => {
  const withOffer = (offer) => buildSimpleCreativePrompt({
    creativePhase: { planSummary: { product: "Blot", objective: "LEADS", offer } },
  });

  it("says the deal reaches every ad when it is campaign-wide", () => {
    expect(withOffer({ description: "20% off sitewide" })).toMatch(/reaches EVERY ad's copy/i);
  });

  // ⚠️ Live 2026-08-18: unstated, the angle-proposal step had no way to know the
  // challenge belonged to one ad, so it planned three ads that all argued it.
  it("names the one ad when the deal is pinned, in the number the owner reads", () => {
    const p = withOffer({ description: "3-month money-back challenge", applies_to_ad_index: 2 });
    expect(p).toMatch(/pinned to Ad 3 ONLY/);
    expect(p).toMatch(/no other ad mentions it/i);
  });

  it("still reads the legacy plural new-customers-only", () => {
    expect(withOffer({ description: "20% off your first order", new_customers_only: true }))
      .toMatch(/new customers only/i);
  });
});
