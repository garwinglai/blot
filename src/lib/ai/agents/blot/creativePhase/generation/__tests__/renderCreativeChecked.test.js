import { describe, it, expect } from "vitest";
import { correctionFor, figuresInPrompt } from "../renderCreativeChecked";

/**
 * ⚠️ THE MEASUREMENT THAT PRODUCED THIS. 18 generations across the three real
 * accounts on 2026-08-15: 4 rerolled, 1 came back clean. The retry was resending
 * the prompt untouched on the theory that "the roll failed, not the prompt" —
 * true for noise, false for anything the prompt causes, which was 3 of the 4.
 * A guard costing 22% more image spend to fix a quarter of what it catches is
 * worth fixing before it runs on real money.
 */
describe("correctionFor", () => {
  it("says nothing when there is nothing to correct", () => {
    expect(correctionFor([])).toBe("");
    expect(correctionFor(undefined)).toBe("");
    expect(correctionFor(["not_a_defect"])).toBe("");
  });

  it("returns one line per defect it knows", () => {
    expect(correctionFor(["duplicated_text"])).toBe("Each piece of text in the frame appears exactly once.");
    const both = correctionFor(["duplicated_text", "garbled_text"]);
    expect(both).toMatch(/exactly once/);
    expect(both).toMatch(/correctly spelled/);
  });

  it("does not repeat itself when a defect is listed twice", () => {
    const out = correctionFor(["garbled_text", "garbled_text"]);
    expect(out.match(/correctly spelled/g)).toHaveLength(1);
  });

  /**
   * ⚠️ THE WHOLE POINT, and the one thing that must never regress. Gemini has no
   * negative prompting: a correction phrased as a prohibition names the defect and
   * gets it drawn again. Every line states the DESIRED end state instead.
   * See feedback_image_prompts_positive_and_short.
   */
  it("phrases every correction positively, with no prohibition and no failure named", () => {
    const all = correctionFor([
      "duplicated_text", "garbled_text", "cropped_text", "foreign_brand", "spec_leak",
    ]);
    expect(all).not.toMatch(/\b(no|not|never|avoid|without|don't|do not)\b/i);
    // The defect names themselves must not travel into the prompt.
    expect(all).not.toMatch(/duplicat|garbl|crop|leak/i);
  });

  // Corrections are RENDERING constraints. The moment one describes a subject, the
  // retry has quietly become a creative decision the owner never approved.
  it("never says what the ad should show", () => {
    const all = correctionFor(Object.keys({
      duplicated_text: 1, garbled_text: 1, cropped_text: 1, foreign_brand: 1, spec_leak: 1,
    }));
    for (const line of all.split(". ").filter(Boolean)) {
      expect(line).toMatch(/text|word|label|brand name|copy/i);
    }
  });

  // Worded identically to the whole-frame rule the t2i and replication paths both
  // state, so a defect is corrected in the language it was specified in.
  it("corrects a foreign brand in the same words the pipeline specifies it", () => {
    expect(correctionFor(["foreign_brand"]))
      .toBe("Every brand name and logo in the frame is this advertiser's own.");
  });
});

describe("figuresInPrompt", () => {
  // ⚠️ THE LIVE MISS, 2026-08-18. A carousel card for a money-back-guarantee ad
  // rendered "ROAS 4.2×" — U+00D7, not the ASCII letter x — and the multiplier arm
  // only knew `x`, so the whole detect-retry-strip chain looked straight past a
  // fabricated performance figure on the one ad that could least afford one.
  it("sees a multiplier however it is written", () => {
    expect(figuresInPrompt("ROAS 4.2×")).toEqual(["4.2x"]);
    expect(figuresInPrompt("ROAS 4.2x")).toEqual(["4.2x"]);
    expect(figuresInPrompt("ROAS 4.2X")).toEqual(["4.2x"]);
    expect(figuresInPrompt("a 3.4 × return")).toEqual(["3.4x"]);
  });

  it("folds the spellings together, so a fact written 4.2x vouches for a scene written 4.2×", () => {
    const allowed = figuresInPrompt("we returned 4.2x on spend");
    const inScene = figuresInPrompt("the panel reads “ROAS 4.2×”");
    expect(inScene.every((f) => allowed.includes(f))).toBe(true);
  });

  it("still catches money and percentages", () => {
    expect(figuresInPrompt("$1,240 spent")).toEqual(["$1,240"]);
    expect(figuresInPrompt("94% match rate")).toEqual(["94%"]);
    expect(figuresInPrompt("$59")).toEqual(["$59"]);
  });

  // The header's stated bias is toward allowing: a false accusation costs a reroll
  // on a good ad, so layout numbers must stay invisible.
  it("leaves layout and progress numbers alone", () => {
    expect(figuresInPrompt("a 3x4 grid of cards")).toEqual([]);
    expect(figuresInPrompt("Month 3 of 3 — Complete")).toEqual([]);
    expect(figuresInPrompt("Step 2, then Day 4 of 14")).toEqual([]);
    expect(figuresInPrompt("#795DA5 on #F4A798")).toEqual([]);
  });

  it("collects across every text it is given, without duplicates", () => {
    expect(figuresInPrompt("$59 a month", "the 4.2x claim", "$59 again").sort())
      .toEqual(["$59", "4.2x"]);
  });
});

describe("correctionFor — advertiser identification", () => {
  // Live 2026-08-18: a pain ad shipped as a question on a violet square whose only
  // brand signal was a small mark with no wordmark, unreadable at feed scale.
  it("asks for the name as legible type, not another mark", () => {
    const line = correctionFor(["advertiser_unidentifiable"]);
    expect(line).toMatch(/name is set as legible type/i);
    expect(line).toMatch(/thumbnail size/i);
  });

  it("combines with other findings without repeating itself", () => {
    const line = correctionFor(["advertiser_unidentifiable", "garbled_text", "advertiser_unidentifiable"]);
    expect(line.match(/legible type/g)).toHaveLength(1);
    expect(line).toMatch(/correctly spelled/i);
  });
});
