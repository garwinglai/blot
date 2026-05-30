import { describe, it, expect } from "vitest";
import { creativePlanProposalSchema } from "../tools/proposeCreativePlan";
import { singleAdCreativeSchema, validateGeneratedAd, CHAR_TARGETS } from "../generation/singleAdSchema";
import { PAS } from "../generation/frameworks";
import { META_LIMITS } from "../generation/metaLimits";

// ad_count is no longer on the proposal schema — it lives on
// phase_state.confirmed_counts as the source of truth, set by confirm_counts.
// Per-angle ad_count_in_angle is OPTIONAL at proposal time (defaults to 0)
// because Blot oversupplies a buffet for the user to pick from. Strict
// count + sum validation runs at confirm_creative_plan instead.
//
// Every angle MUST cite an anchor verbatim — anchor_quote + anchor_source —
// plus answer competitor_differentiation so generic slop is rejected before
// it reaches the user.
const validProposal = {
  rationale: "Three angles balance proof, problem framing, and product clarity.",
  buyer_reason_map:
    "Drivers: stays soft after months of washing (functional), thousands already trust it (social). Objections: will it pill, is it worth the price. Angle 1 owns longevity; angle 2 owns proof.",
  angles: [
    {
      label: "Benefit-led",
      framework: "PAS",
      awareness_level: "solution_aware",
      ad_count_in_angle: 2,
      rationale: "Direct value-prop framing works for solution-aware browsers",
      anchor_quote: "softest tee I have ever worn, holds up wash after wash",
      anchor_source: "review",
      competitor_differentiation: "Most competitors lead with style; this leans on tactile longevity which our reviews specifically call out.",
      buyer_reason: "the tee actually stays soft after months of washing",
      angle_strategy: "desire",
    },
    {
      label: "Social proof",
      awareness_level: "problem_aware",
      ad_count_in_angle: 1,
      rationale: "Real reviews carry the angle",
      anchor_quote: "five stars from real verified buyers",
      anchor_source: "past_winner",
      competitor_differentiation: "Generic skincare leads with ingredients; we lead with the count of repeat purchasers nobody else can claim.",
      buyer_reason: "thousands of verified buyers already trust it",
      angle_strategy: "social_proof",
    },
  ],
  asset_mapping: [
    { ad_index: 0, asset_id: "22222222-2222-2222-2222-222222222222", reasoning: "Lifestyle shot matches benefit framing" },
    { ad_index: 1, asset_id: null, reasoning: "No asset yet" },
  ],
};

describe("creativePlanProposalSchema", () => {
  it("accepts a complete valid proposal", () => {
    expect(() => creativePlanProposalSchema.parse(validProposal)).not.toThrow();
  });

  it("accepts proposal without asset_mapping (optional)", () => {
    const { asset_mapping: _, ...withoutAssets } = validProposal;
    expect(() => creativePlanProposalSchema.parse(withoutAssets)).not.toThrow();
  });

  it("accepts angle with ad_count_in_angle omitted (defaults to 0 for oversupplied buffet)", () => {
    const { ad_count_in_angle: _, ...buffetAngle } = validProposal.angles[0];
    const parsed = creativePlanProposalSchema.parse({
      ...validProposal,
      angles: [buffetAngle, validProposal.angles[1]],
    });
    expect(parsed.angles[0].ad_count_in_angle).toBe(0);
  });

  it("rejects rationale shorter than 20 chars", () => {
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, rationale: "too short" }),
    ).toThrow();
  });

  it("rejects empty angles array", () => {
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, angles: [] }),
    ).toThrow();
  });

  it("rejects angle missing anchor_quote", () => {
    const { anchor_quote: _, ...noAnchor } = validProposal.angles[0];
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, angles: [noAnchor] }),
    ).toThrow();
  });

  it("rejects angle with invalid anchor_source enum", () => {
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [{ ...validProposal.angles[0], anchor_source: "vibes" }],
      }),
    ).toThrow();
  });

  it("rejects angle missing competitor_differentiation", () => {
    const { competitor_differentiation: _, ...noDiff } = validProposal.angles[0];
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, angles: [noDiff] }),
    ).toThrow();
  });

  it("rejects invalid awareness_level enum", () => {
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [{ ...validProposal.angles[0], awareness_level: "vibing" }],
      }),
    ).toThrow();
  });

  it("rejects angle missing angle_strategy (required for cohort diversity)", () => {
    const { angle_strategy: _, ...noStrategy } = validProposal.angles[0];
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, angles: [noStrategy] }),
    ).toThrow();
  });

  it("rejects invalid angle_strategy enum value", () => {
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [{ ...validProposal.angles[0], angle_strategy: "vibes" }],
      }),
    ).toThrow();
  });

  it("rejects angle missing buyer_reason (required for cohort diversity)", () => {
    const { buyer_reason: _, ...noReason } = validProposal.angles[0];
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, angles: [noReason] }),
    ).toThrow();
  });

  it("rejects buyer_reason shorter than 12 chars", () => {
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [{ ...validProposal.angles[0], buyer_reason: "too short" }],
      }),
    ).toThrow();
  });

  it("rejects proposal missing buyer_reason_map (STEP 0 thinking)", () => {
    const { buyer_reason_map: _, ...noMap } = validProposal;
    expect(() => creativePlanProposalSchema.parse(noMap)).toThrow();
  });

  it("rejects two angles sharing the same angle_strategy (uniqueness refine)", () => {
    const dupe = {
      ...validProposal.angles[1],
      angle_strategy: validProposal.angles[0].angle_strategy,
    };
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [validProposal.angles[0], dupe],
      }),
    ).toThrow();
  });
});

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
    headline: "Tees that get softer with washes",
    description: "Soft, fitted",
    cta: "SHOP_NOW",
  };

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
