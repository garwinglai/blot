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
    /**
     * ⚠️ THE FIXTURE BODY WAS 190 CHARACTERS AND IS NOW 111. It was not changed to
     * suit a stricter schema — it was changed because it was never a shippable ad.
     * Meta cuts the feed at 125, so the old fixture's mechanism and its offer both
     * sat behind "...See more", which is exactly the defect the owner reported
     * against live copy running 185-267 chars.
     */
    primary_text_breakdown: [
      { slot: "PROBLEM", text: "Basic tees feel like cardboard by wash 3.", source: "review:r1" },
      { slot: "AGITATE", text: "Collars stretch. Seams pucker.", source: null },
      { slot: "MECHANISM", text: "Pima softens every wash.", source: "brand_fact:pima_cotton" },
      { slot: "STAKE", text: "30 days, free returns.", source: null },
    ],
    primary_text:
      "Basic tees feel like cardboard by wash 3. Collars stretch. Seams pucker. Pima softens every wash. 30 days, free returns.",
    primary_text_alternates: [
      "Wash three and most tees are cardboard. Pima goes the other way. 30 days to try, free returns.",
      "Your tee shouldn't get worse. Pima softens instead of stiffening. Free returns, 30 days.",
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

  /**
   * ⚠️ THIS TEST ASSERTED THE OPPOSITE AND WAS THE BUG, WRITTEN DOWN.
   *
   * It was named "accepts a primary_text in the yellow zone (over 125 display,
   * under 2200 api)" and it passed a 500-character body, on the reasoning that the
   * schema "only rejects unshippable copy" and validateGeneratedAd would warn.
   * validateGeneratedAd has no production caller — it is imported by this file and
   * nowhere else — so the warning was never raised to anyone, and the tolerance
   * this test protected is why all eight bodies on live plan 6dfaf726 shipped at
   * 185-267 characters against a 125-character cut.
   *
   * Copy a reader never sees is not a warning, it is a defect. The schema is the
   * only layer that can force a retry, so the cap lives there now.
   */
  it("rejects a primary_text that would truncate on the feed", () => {
    const overDisplay = "x".repeat(META_LIMITS.primary_text.display_max + 1);
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_text: overDisplay }),
    ).toThrow();
  });

  it("accepts a primary_text that lands exactly on the display cut", () => {
    const exact = "x".repeat(META_LIMITS.primary_text.display_max);
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_text: exact }),
    ).not.toThrow();
  });

  it("rejects a headline that would truncate on mobile feed", () => {
    const overDisplay = "x".repeat(META_LIMITS.headline.display_max + 1);
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, headline: overDisplay }),
    ).toThrow();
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
