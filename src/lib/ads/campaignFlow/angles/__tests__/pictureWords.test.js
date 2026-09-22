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
import { pictureWords, insiderWords, foreignDomains } from "../pictureWords";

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

/**
 * ⚠️ THE ONE PLACE A LEXICAL CHECK WORKS, AND IT HAD TO BE MEASURED TO KNOW THAT. The same
 * idea applied to hooks is backwards: the two mechanism hooks shared one word with their
 * buyer_reason and the best hook in the set shared none, so an overlap rule keeps the bad
 * lines and rejects the good one. Scene words fail as NOUNS instead, and those are a short
 * closed list — which is checkable, and was checked against every line these dogfoods drew.
 */
describe("a frame that only reads from inside the product", () => {
  it("catches the metric names a status panel prints", () => {
    expect(insiderWords(["ROAS last week: 4.1 \u2192 This week: 1.2"])).toHaveLength(1);
    expect(insiderWords(["Budget pacing \u2014 on track", "Ad set: Prospecting", "Creative fatigue"])).toHaveLength(3);
  });

  // Blot does not pick ages — the plan buys Advantage+ — so a frame naming a band shows the
  // product doing something it did not do. It came back in two separate runs.
  it("catches an age band drawn into the frame", () => {
    expect(insiderWords(["Audience: Founders \u00b7 28\u201345"])).toHaveLength(1);
    expect(insiderWords(["Audience: Scaling buyers, 35-54"])).toHaveLength(1);
  });

  /**
   * ⚠️ A FLAGGED AD IS REDRAWN, SO A FALSE POSITIVE COSTS A GOOD PICTURE. These are real
   * lines from three businesses plus the adjacent-trade words a wider list would trip on:
   * a sales trainer's customer really does say "prospecting", and "first impression" is
   * ordinary English. None of them may flag.
   */
  it("leaves every real ad line alone", () => {
    const real = [
      "You spent it. You can't explain it.", "Spent the budget. Got nothing back.",
      "$0 in sales. Still no idea why.", "Most winners die in 3-4 weeks",
      "Freelancer chaos \u2192 One shoot day", "Comfortable from step one", "No blisters.",
      "40 images + 6 videos. 7 days.", "Agency results. No agency bill.", "Campaign: Summer Push",
      "Make a strong first impression", "Cold calling and prospecting, handled",
      "Conversion rate you can feel", "$59 / mo", "One shoe. Every occasion.",
    ];
    expect(insiderWords(real)).toEqual([]);
  });

  it("is empty for a wordless picture", () => {
    expect(insiderWords([])).toEqual([]);
    expect(insiderWords(null)).toEqual([]);
  });
});

/**
 * ⚠️ A WRONG DOMAIN IS THE ONE THING IN A PICTURE THAT IS CHECKABLE AGAINST A FACT, and it
 * shipped. Live 2026-09-22 an ad was drafted reading "blot.so · AI that tells you what your
 * spend actually did" for a business that is blot.dev everywhere it is recorded. Every click
 * that ad buys lands nowhere, or on somebody else's site.
 */
describe("an address that is not theirs", () => {
  const owned = ["blot.dev"];

  it("catches the domain nobody owns", () => {
    expect(foreignDomains(["blot.so \u00b7 AI that tells you what your spend did"], owned)).toHaveLength(1);
    expect(foreignDomains(["Try blot.com today"], owned)).toHaveLength(1);
  });

  it("leaves their own address alone, however it is written", () => {
    expect(foreignDomains(["blot.dev", "www.blot.dev", "https://blot.dev/pricing", "app.blot.dev"], owned)).toEqual([]);
  });

  // Their own url arrives in every shape a product row holds it in.
  it("reads the advertiser's address out of whatever shape it is stored in", () => {
    expect(foreignDomains(["blot.dev"], ["https://www.blot.dev/"])).toEqual([]);
  });

  it("says nothing when there is no address on record to judge against", () => {
    expect(foreignDomains(["blot.so"], [])).toEqual([]);
    expect(foreignDomains(["a shoe on a floor"], owned)).toEqual([]);
  });
});

describe("half a line is not a second line", () => {
  // The prompt names the headline once to write it and again to set each half at its own
  // size, and the owner read the same words three times over.
  it("keeps the whole line and drops the halves", () => {
    const prompt = 'The headline "$3,000/mo vs. $59/mo" is set in two sizes: "$3,000/mo" medium '
      + 'and "vs. $59/mo" heavy.';
    expect(pictureWords(prompt)).toEqual(["$3,000/mo vs. $59/mo"]);
  });

  it("keeps two lines that merely share a word", () => {
    expect(pictureWords('"Spent the budget." above "Got nothing back."')).toHaveLength(2);
  });
});
