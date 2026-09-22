/**
 * The words a picture will print, read back out of the prompt that makes it.
 *
 * ⚠️ THE PICTURE WAS THE ONE SURFACE WITH NO CHECK ON IT, and it is where the false claims
 * landed — "Auto-optimized daily" on a product whose own copy says the owner approves every
 * move, and a competitor column claiming an agency does no strategy and no reporting. Both
 * were approved, technically, inside a two-hundred-word instruction behind a folded bar.
 * Pulling them out is not a truth check; it is what makes the approval mean something.
 */
import { describe, it, expect } from "vitest";
import { pictureWords } from "../pictureWords";

describe("what the frame will say", () => {
  const table = 'A designed square ad on charcoal. A comparison table: columns headed "The Old Way" '
    + 'and "Blot", rows reading "Manual A/B testing" against "Auto-optimized daily". The headline '
    + '"Strategy. Creative. Optimization." sits above it.';

  it("pulls every line the prompt sets, in the order it sets them", () => {
    expect(pictureWords(table)).toEqual([
      "The Old Way", "Blot", "Manual A/B testing", "Auto-optimized daily", "Strategy. Creative. Optimization.",
    ]);
  });

  it("leads with the drafted headline, which is the line the ad is named by", () => {
    expect(pictureWords('Type on violet. "Not you." beneath it.', "The leak was the ad.")).toEqual([
      "The leak was the ad.", "Not you.",
    ]);
  });

  // The prompt names a line once to set it and again to place it, and the same words twice
  // would read as two lines in the frame.
  it("says a repeated line once", () => {
    expect(pictureWords('"Half price" in white. "Half price" is the only type in the frame.')).toEqual(["Half price"]);
    expect(pictureWords('"Half price" set large.', "half price")).toEqual(["half price"]);
  });

  /**
   * ⚠️ A WORDLESS PICTURE IS A REAL, CHOSEN OUTCOME. Returning a guess at what it "probably"
   * says would put words in front of the owner that the frame will never carry.
   */
  it("is empty for a picture with no type in it", () => {
    expect(pictureWords("A single shoe on a warm oak floor beside a front door, shot handheld.")).toEqual([]);
    expect(pictureWords(null)).toEqual([]);
  });

  // A quoted sentence that long is art direction talking about the shot, not type in it.
  it("leaves a long quoted passage out", () => {
    const essay = `"${"word ".repeat(40)}"`;
    expect(pictureWords(`A desk at dawn. ${essay}`)).toEqual([]);
  });
});
