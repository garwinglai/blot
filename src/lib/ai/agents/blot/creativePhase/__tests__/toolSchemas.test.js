import { describe, it, expect } from "vitest";
import { creativePlanProposalSchema } from "../tools/proposeCreativePlan";
import { singleAdCreativeSchema } from "../generation/singleAdSchema";

const validProposal = {
  plan_id: "11111111-1111-1111-1111-111111111111",
  rationale: "Three angles balance proof, problem framing, and product clarity.",
  ad_count: 3,
  angles: [
    {
      label: "Benefit-led",
      framework: "PAS",
      awareness_level: "solution_aware",
      ad_count_in_angle: 2,
      rationale: "Direct value-prop framing works for solution-aware browsers",
      voice_anchor_citations: ["reviews:Alex 5★"],
    },
    {
      label: "Social proof",
      awareness_level: "problem_aware",
      ad_count_in_angle: 1,
      rationale: "Real reviews carry the angle",
      voice_anchor_citations: ["reviews:Sam 5★", "past_winners:proof"],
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

  it("rejects rationale shorter than 20 chars", () => {
    expect(() =>
      creativePlanProposalSchema.parse({ ...validProposal, rationale: "too short" }),
    ).toThrow();
  });

  it("rejects ad_count <1 or >20", () => {
    expect(() => creativePlanProposalSchema.parse({ ...validProposal, ad_count: 0 })).toThrow();
    expect(() => creativePlanProposalSchema.parse({ ...validProposal, ad_count: 21 })).toThrow();
  });

  it("rejects angles with empty voice_anchor_citations", () => {
    expect(() =>
      creativePlanProposalSchema.parse({
        ...validProposal,
        angles: [{ ...validProposal.angles[0], voice_anchor_citations: [] }],
      }),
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
});

describe("singleAdCreativeSchema", () => {
  const validAd = {
    hook: "Six clicks to your next favorite tee",
    headline: "Soft, fitted, machine-washable",
    primary_texts: [
      "We made this tee because most of the basics in your drawer probably feel like cardboard after three washes. Ours uses long-staple Pima cotton that gets softer over time instead of stiffer, fits closer through the shoulders without binding at the seams, and survives a hundred cycles without pilling or stretching out at the collar. We tested fourteen weights before landing on this one. Pick a color and try it for thirty days. If it does not become your favorite, send it back free.",
      "Tired of replacing your white tees every six months because they yellow or go see-through? This one uses a heavier eight-ounce cotton that holds its shape through dozens of washes, never fades to that sad gray, and looks intentional whether you wear it under a blazer for work or with jeans on the weekend. Made in a family-owned mill we have visited three times. Free shipping over fifty dollars. Comes in nine colors including the off-white that is almost impossible to find anywhere else.",
    ],
    description: "Soft, fitted, lasting",
    cta: "SHOP_NOW",
    reasoning: "Hook leads with specificity (six clicks), headline benefits-led, primary texts vary problem framing vs solution framing",
  };

  it("accepts a valid ad", () => {
    expect(() => singleAdCreativeSchema.parse(validAd)).not.toThrow();
  });

  it("rejects hook outside 6-12 words", () => {
    expect(() => singleAdCreativeSchema.parse({ ...validAd, hook: "Buy now" })).toThrow();
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, hook: "Buy now and please consider this for purchase very seriously today before stocks run out" }),
    ).toThrow();
  });

  it("rejects headline >8 words", () => {
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, headline: "This headline is way too long for the meta field" }),
    ).toThrow();
  });

  it("rejects primary_text outside 50-125 words", () => {
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_texts: ["short", validAd.primary_texts[1]] }),
    ).toThrow();
  });

  it("rejects non-Meta cta", () => {
    expect(() => singleAdCreativeSchema.parse({ ...validAd, cta: "TAP_FOR_FREE_GIFT" })).toThrow();
  });

  it("rejects exactly one primary_text (must be two)", () => {
    expect(() =>
      singleAdCreativeSchema.parse({ ...validAd, primary_texts: [validAd.primary_texts[0]] }),
    ).toThrow();
  });
});
