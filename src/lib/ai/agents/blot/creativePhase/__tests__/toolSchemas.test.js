import { describe, it, expect } from "vitest";
import { singleAdCreativeSchema, validateGeneratedAd, CHAR_TARGETS } from "../generation/singleAdSchema";
import { PAS } from "../generation/frameworks";
import { META_LIMITS } from "../generation/metaLimits";

// NOTE: creativePlanProposalSchema (the gated-trio propose/revise wrapper) was
// removed with the trio. The live per-ad shape singleAdCreativeSchema is below;
// the per-angle angleProposalSchema is exercised via the lock_creative_angles flow.

describe("singleAdCreativeSchema (slot-architecture v1)", () => {
  // Slot-architecture v1: body comes as primary_text_breakdown (one entry
  // per framework slot) AND a derived primary_text (the joined string).
  // strategy_reasoning is FIRST (chain-of-thought before output).
  const validAd = {
    strategy_reasoning:
      "Audience is problem-aware. Using PAS framework. Headline strategy: contradiction. Slots: PROBLEM cites review:r1, AGITATE generic consequence, MECHANISM cites brand_fact:pima, STAKE generic guarantee.",
    primary_text_breakdown: [
      { slot: "PROBLEM", text: "Most basic tees feel like cardboard after three washes.", source: "review:r1" },
      { slot: "AGITATE", text: "The collar stretches, the seams pucker.", source: null },
      { slot: "MECHANISM", text: "Long-staple Pima cotton gets softer with every wash.", source: "brand_fact:pima_cotton" },
      { slot: "STAKE", text: "Try a color for thirty days, free returns.", source: null },
    ],
    primary_text:
      "Most basic tees feel like cardboard after three washes. The collar stretches, the seams pucker. Long-staple Pima cotton gets softer with every wash. Try a color for thirty days, free returns.",
    primary_text_alternates: [
      "Three washes in, most basic tees feel like cardboard. Long-staple Pima goes the other way and gets softer every time. Thirty days to try a color, free returns.",
      "Your tee shouldn't be worse than the day you bought it. Pima cotton softens with each wash instead of stiffening. Free returns for thirty days.",
    ],
    headline: "Tees that get softer with washes",
    headline_alternates: ["The tee that outlasts the drawer", "Why is your basic tee stiff?"],
    description: "Soft, fitted",
    cta: "SHOP_NOW",
  };

  // ⚠️ ALTERNATES ARE REQUIRED, so a fixture without them must fail — that is the
  // whole point of requiring them. Meta serves up to five wordings per ad and
  // picks per impression; a writer that hands back one has decided the copy once
  // and denied Meta the only thing it is better than us at.
  it("rejects an ad that offers Meta a single wording", () => {
    const { headline_alternates: _h, ...noAlternates } = validAd;
    expect(() => singleAdCreativeSchema.parse(noAlternates)).toThrow();
  });

  it("rejects a token single alternate — Meta needs something to choose between", () => {
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, headline_alternates: ["Only one"] }),
    ).toThrow();
  });

  /**
   * ⚠️ NO PER-STRING LENGTH CAP ON AN ALTERNATE, DELIBERATELY. A `.max()` on an
   * array member fails the WHOLE object, so one long alternate would cost the
   * entire ad — that exact shape shipped twice this month on the carousel path.
   * Length is a deterministic drop in copyVariants, where it costs one alternate.
   */
  it("does not fail the whole ad over one long alternate", () => {
    expect(() =>
      singleAdCreativeSchema.parse({
        ...validAd,
        headline_alternates: ["x".repeat(META_LIMITS.headline.api_max + 50), "A real second headline"],
      }),
    ).not.toThrow();
  });

  it("accepts a complete valid ad with slot breakdown", () => {
    expect(() => singleAdCreativeSchema.parse(validAd)).not.toThrow();
  });

  it("accepts an ad without description (optional field)", () => {
    const { description: _, ...withoutDesc } = validAd;
    expect(() => singleAdCreativeSchema.parse(withoutDesc)).not.toThrow();
  });

  it("rejects a non-Meta cta", () => {
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, cta: "TAP_FOR_FREE_GIFT" }),
    ).toThrow();
  });

  it("rejects a headline that's structurally degenerate (too short)", () => {
    expect(() => singleAdCreativeSchema.parse({ ...validAd, headline: "x" })).toThrow();
  });

  it("rejects a breakdown with fewer than 2 slots", () => {
    expect(() =>
      singleAdCreativeSchema.parse({
        ...validAd,
        primary_text_breakdown: [{ slot: "PROBLEM", text: "Just one slot.", source: null }],
      }),
    ).toThrow();
  });

  it("rejects a breakdown with more than 6 slots", () => {
    const tooMany = Array.from({ length: 7 }, (_, i) => ({
      slot: `SLOT_${i}`,
      text: "filler text",
      source: null,
    }));
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_text_breakdown: tooMany }),
    ).toThrow();
  });

  it("rejects a primary_text past Meta's hard API cap", () => {
    const tooLong = "x".repeat(META_LIMITS.primary_text.api_max + 1);
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_text: tooLong }),
    ).toThrow();
  });

  // Display-threshold tolerance: schema only rejects unshippable copy.
  // Going into the yellow zone (over display, under api) is allowed and
  // flagged by validateGeneratedAd as a warning instead.
  it("accepts a primary_text in the yellow zone (over 125 display, under 2200 api)", () => {
    const yellowZone = "x".repeat(500);
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_text: yellowZone }),
    ).not.toThrow();
  });
});

describe("validateGeneratedAd (char-zone + citation warnings)", () => {
  it("returns no warnings when every field is in the green zone", () => {
    const generated = {
      headline: "Soft basics",
      primary_text: "Short body under 125 chars.",
    };
    expect(validateGeneratedAd(generated)).toEqual([]);
  });

  it("flags a headline that's over the display threshold (yellow zone)", () => {
    const overDisplay = "x".repeat(META_LIMITS.headline.display_max + 5);
    const warnings = validateGeneratedAd({ headline: overDisplay });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      type: "length",
      field: "headline",
      display_max: META_LIMITS.headline.display_max,
      api_max: META_LIMITS.headline.api_max,
    });
  });

  it("flags a primary_text in the yellow zone", () => {
    const overDisplay = "x".repeat(META_LIMITS.primary_text.display_max + 10);
    const warnings = validateGeneratedAd({ primary_text: overDisplay });
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ type: "length", field: "primary_text" });
  });

  it("flags a missing citation when a required-citation slot has source=null", () => {
    const generated = {
      primary_text_breakdown: [
        { slot: "PROBLEM", text: "Pain text", source: null }, // PROBLEM requires citation
        { slot: "AGITATE", text: "Agitate text", source: null }, // does not require
        { slot: "MECHANISM", text: "Mechanism text", source: "brand_fact:foo" },
        { slot: "STAKE", text: "Stake text", source: null },
      ],
    };
    const warnings = validateGeneratedAd(generated, PAS);
    expect(warnings.some((w) => w.type === "missing_citation" && w.slot === "PROBLEM")).toBe(true);
    expect(warnings.some((w) => w.type === "missing_citation" && w.slot === "MECHANISM")).toBe(false);
    expect(warnings.some((w) => w.type === "missing_citation" && w.slot === "AGITATE")).toBe(false);
  });

  it("exposes CHAR_TARGETS pointing at META_LIMITS", () => {
    expect(CHAR_TARGETS.headline).toEqual(META_LIMITS.headline);
    expect(CHAR_TARGETS.primary_text).toEqual(META_LIMITS.primary_text);
    expect(CHAR_TARGETS.description).toEqual(META_LIMITS.description);
  });
});
