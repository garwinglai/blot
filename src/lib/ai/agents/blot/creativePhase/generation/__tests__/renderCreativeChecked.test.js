import { describe, it, expect } from "vitest";
import { correctionFor } from "../renderCreativeChecked";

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
