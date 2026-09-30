import { describe, it, expect } from "vitest";
import { formatBrandKitAsContext } from "../data-context";

/**
 * ⚠️ WHY THIS FILE EXISTS: "BLOT KEEPS PROPOSING THE SAME TWO ANGLES."
 *
 * The cause was not templating in the backend. It was starvation at the front.
 * `formatBrandKitAsContext` renders [BUSINESS CONTEXT], the only brand material in the
 * prompt at the moment angles are written, and it rendered `value_props` while silently
 * dropping the rest of the feedstock buildBrandKit already loads on every turn.
 *
 * The kit's pain points, use cases and origin story were retired 2026-09-29 (angles
 * were copied from the pain points verbatim), so what remains to carry is the tagline,
 * the positioning and the voice examples, and the retired fields must stay out.
 *
 * Verified against the live 2026-09-10 run: both shipped angles' stored `anchor_quote`
 * values were `value_props[1]` and `value_props[0]`, character for character, and all
 * six angles offered mapped onto three of those four strings. A model handed four
 * capability statements writes paraphrases of four capability statements, every time.
 *
 * These tests fail if the feedstock is dropped again.
 */

// The live account's real values, so a regression is measured against the actual bug.
const LIVE_KIT = {
  business_name: "Blot",
  industry: "Technology & SaaS",
  target_audience: "Founders of product and service businesses who run their own Meta ads",
  tagline: "The AI agent for founders running Meta Ads",
  value_props: [
    "Automates Meta ads planning, building, and management",
    "Delivers agency-level recommendations at 10× the speed",
  ],
  positioning_notes: "Sits between DIY ad tools and a full agency retainer.",
  brand_voice_examples: ["No AI slop.", "You approve every move."],
  // Retired fields an old branding row still holds. Nothing may render them.
  pain_points: ["Ad creative fatigue hitting in as few as 5 days"],
  use_cases: ["Launching a new product with no past ad data"],
  brand_story: "Built after watching founders burn budget on agencies that never reported back.",
};

describe("[BUSINESS CONTEXT] carries the material an angle can actually be written from", () => {
  const out = formatBrandKitAsContext(LIVE_KIT);

  it("renders the feedstock that remains", () => {
    expect(out).toContain("Sits between DIY ad tools and a full agency retainer");
    expect(out).toContain("No AI slop.");
    expect(out).toContain("The AI agent for founders running Meta Ads");
  });

  it("never renders the retired buyer fields, even when an old row holds them", () => {
    expect(out).not.toContain("Ad creative fatigue");
    expect(out).not.toContain("Launching a new product with no past ad data");
    expect(out).not.toContain("burn budget on agencies");
    expect(out).not.toMatch(/Problems this product|Situations it gets used|Origin story/);
  });

  it("still renders what it always did, so nothing was traded away", () => {
    expect(out).toContain("Business: Blot");
    expect(out).toContain("Automates Meta ads planning");
    expect(out).toContain("Founders of product and service businesses");
  });

  /**
   * ⚠️ THE LINE THAT KEEPS THE BAN AND THE USE APART.
   *
   * The diagnosis beat forbids reciting these to the owner as a claim about their buyer,
   * and that stays: they are Blot's own guess from a homepage scrape, and one live row
   * holds another company's product entirely. But "never tell the owner this is their
   * buyer" and "never let it spark an idea" are different rules. Angles are proposed and
   * approved before a cent is spent, so a wrong starting point costs a rejected
   * suggestion, while silence costs the same two angles forever.
   */
  it("frames the feedstock as raw material, never as a finding to read back", () => {
    expect(out).toContain("[ANGLE FEEDSTOCK — raw material, not findings]");
    expect(out).toMatch(/NEVER recite it\s+back to them/);
    expect(out).toMatch(/on some accounts it is wrong or belongs to another/);
  });

  it("says nothing at all when there is no feedstock, rather than an empty heading", () => {
    const thin = formatBrandKitAsContext({ business_name: "Thin", value_props: ["x"] });
    expect(thin).toContain("Business: Thin");
    expect(thin).not.toContain("ANGLE FEEDSTOCK");
  });

  it("bounds a long list so one brand cannot eat the prompt", () => {
    const many = formatBrandKitAsContext({
      business_name: "Many",
      brand_voice_examples: Array.from({ length: 40 }, (_, i) => `line number ${i}`),
    });
    expect(many).toContain("line number 0");
    expect(many).not.toContain("line number 39");
  });

  it("is safe on a null kit and on malformed entries", () => {
    expect(formatBrandKitAsContext(null)).toBeNull();
    const messy = formatBrandKitAsContext({
      business_name: "Messy",
      brand_voice_examples: [null, "", "   ", "a real one"],
    });
    expect(messy).toContain("a real one");
  });
});
