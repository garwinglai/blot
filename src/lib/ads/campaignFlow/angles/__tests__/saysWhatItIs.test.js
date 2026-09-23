/**
 * Can a stranger say what is being sold, from the parts of the ad they actually read?
 *
 * ⚠️ THE PLATFORM WAS ONLY EVER IN THE BODY COPY. Live 2026-09-22 both ads in a set named
 * Meta exactly once each, in `primary_text` — the line a feed scroller passes. What the two
 * always-read surfaces said was "Which ad paid off?" and "Agency brain. No agency fees.",
 * which to a cold founder could be Google, TikTok, a spreadsheet, or a recruiting firm.
 *
 * ⚠️ AND A PLAIN OVERLAP RULE PASSES BOTH OF THEM, which is the point of this file. They DO
 * use words from the business's own description — "ads", "agency" — and those are exactly
 * the words that make an ad ambiguous. Only the distinctive ones count.
 */
import { describe, it, expect } from "vitest";
import { distinctiveTerms, carriesWhatItIs } from "../saysWhatItIs";

const research = (over = {}) => ({
  sections: {
    brand: {
      business: {
        name: "Blot",
        description: "Blot is an AI agent that plans, builds and manages Meta (Facebook & Instagram) ad campaigns for founders.",
        tagline: "The AI agent for founders running Meta Ads",
        value_props: [],
        ...over,
      },
    },
    product: { title: "Blot" },
  },
});

describe("what would tell a stranger what this is", () => {
  it("keeps the words only this business would use", () => {
    const terms = distinctiveTerms(research());
    expect(terms.has("meta")).toBe(true);
    expect(terms.has("facebook")).toBe(true);
    expect(terms.has("instagram")).toBe(true);
  });

  /**
   * ⚠️ THE GENERIC CATEGORY WORDS ARE THE AMBIGUITY, so they are not evidence of anything.
   * Every business in the category can claim them, which is why an ad built on them tells
   * the reader nothing about which one they are looking at.
   */
  it("throws away the words every competitor could claim", () => {
    const terms = distinctiveTerms(research());
    for (const generic of ["ads", "ad", "campaigns", "agency", "marketing", "strategy"]) {
      expect(terms.has(generic), generic).toBe(false);
    }
  });

  // The name is what the ad is selling, never what the ad is about. "Blot" in a headline
  // tells a stranger nothing, which is the hole in the rule this one sits beside.
  it("does not count the business's own name", () => {
    expect(distinctiveTerms(research()).has("blot")).toBe(false);
  });
});

describe("the lines that actually failed, and the ones that did not", () => {
  const terms = distinctiveTerms(research());

  it("fails the two headlines that shipped", () => {
    expect(carriesWhatItIs("Which ads pay for themselves?", terms)).toBe(false);
    expect(carriesWhatItIs("The next move, made for you", terms)).toBe(false);
  });

  it("fails the frames that shipped with them", () => {
    expect(carriesWhatItIs("Which ad paid off?", terms)).toBe(false);
    expect(carriesWhatItIs("Agency brain. No agency fees.", terms)).toBe(false);
  });

  it("passes the same line once it names the platform", () => {
    expect(carriesWhatItIs("Which Meta ads pay for themselves?", terms)).toBe(true);
  });

  /**
   * ⚠️ IT MUST NOT PUNISH A BUSINESS THAT WAS ALREADY DOING IT RIGHT. A physical product
   * names itself in the headline; a service names what it hands over. Both shipped in these
   * dogfoods and both are exactly what the rule is asking for.
   */
  it("passes the businesses that never had this problem", () => {
    const shoes = distinctiveTerms({
      sections: {
        brand: { business: { name: "Allbirds", description: "Allbirds makes shoes from natural materials like merino wool and eucalyptus." } },
        product: { title: "Merino Wool Runner" },
      },
    });
    expect(carriesWhatItIs("Merino Wool Runner. $98", shoes)).toBe(true);

    const studio = distinctiveTerms({
      sections: {
        brand: { business: { name: "Northgate Studio", description: "Northgate Studio shoots product photos and short ad videos, 40 edited images and 6 short videos from one shoot day." } },
        product: { title: "Ad Creative Shoot" },
      },
    });
    expect(carriesWhatItIs("40 images + 6 videos. 7 days.", studio)).toBe(true);
  });

  // Nothing on record to judge against is not a failure — it is an unknown, and inventing a
  // rejection out of it would block every business whose kit is thin.
  it("says nothing when the business has recorded nothing about itself", () => {
    expect(carriesWhatItIs("anything at all", distinctiveTerms(null))).toBe(true);
  });
});

/**
 * ⚠️ ONLY NAMES, NUMBERS AND THE PRODUCT'S OWN TITLE COUNT (measured 2026-09-23).
 *
 * Taking every non-generic word out of the business description let three real lines
 * through that tell a stranger nothing. Two passed on VERBS lifted out of "plans, builds
 * and manages Meta ad campaigns" — every business alive builds or runs something, so a
 * verb narrows nothing. One passed on the BUYER, and who an ad is for is never what it
 * sells.
 *
 * "Campaigns running" is the one that matters: two words of interface furniture inside a
 * fake product screenshot, satisfying the test that exists to prove a picture can be
 * understood on its own.
 */
describe("the words that were passing and should not have been", () => {
  const terms = distinctiveTerms(research());

  it("stops a verb standing in for what the thing is", () => {
    expect(carriesWhatItIs("Blot builds your campaigns for $59", terms)).toBe(false);
    expect(carriesWhatItIs("Campaigns running", terms)).toBe(false);
  });

  it("stops the buyer standing in for what the thing is", () => {
    expect(carriesWhatItIs("Agency-level ads, made for founders", terms)).toBe(false);
  });

  /**
   * ⚠️ "AI" IS A CATEGORY WORD NOW, whatever it was five years ago. It is capitalised, so
   * it reads as a name — and it was the last thing letting a bare logotype through.
   */
  it("stops AI counting as a name", () => {
    expect(carriesWhatItIs("An agency in one AI chat", terms)).toBe(false);
    expect(carriesWhatItIs("Blot AI", terms)).toBe(false);
    expect(terms.has("ai")).toBe(false);
  });

  it("keeps only what a stranger could actually learn from", () => {
    expect([...terms].sort()).toEqual(["facebook", "instagram", "meta"]);
  });
});

/**
 * ⚠️ SCORED ON EVERY AD THESE DOGFOODS PRODUCED, because a check nobody measured is how
 * two of this file's siblings shipped rules that fired on nothing. `want` is whether a
 * cold stranger could say what is being sold. 33 real headlines, the 7 lines drawn into
 * the two frames of 2026-09-23, and two businesses that never had this problem.
 *
 * The bar is BOTH numbers at zero. A false fail is worse than a false pass here: it
 * triggers a redraw and can push out an ad that was fine.
 */
describe("scored against every ad that has really been written", () => {
  const HEADLINES = [
    [1, "Stop paying to learn Meta the hard way"], [0, "Agency-level ads, made for founders"],
    [0, "Know where every ad dollar went"], [0, "Stop guessing what's working"],
    [0, "The calls a pro makes, for you"], [0, "Your whole ad team, for $59 a month"],
    [1, "Stop running your Meta ads blind"], [0, "Know what your ads did"],
    [0, "Straight answers on your spend"], [0, "Your media buyer for $59"],
    [0, "Always know your next move"], [0, "Stop guessing on your ad spend"],
    [0, "Know what your ads are doing"], [0, "The strategy without the retainer"],
    [0, "Know what your ad spend bought"], [0, "Stop paying for dead ads"],
    [0, "Agency work, no agency bill"], [0, "Which ads pay for themselves?"],
    [0, "The next move, made for you"], [0, "An agency in one AI chat"],
    [0, "Stop guessing what's broken"], [1, "Blot runs your Meta ads for you"],
    [1, "Blot runs your Meta ads for less"], [0, "Stop paying to learn what doesn't work"],
    [0, "Agency-level ads, founder pricing"], [1, "Your Meta ads, run end to end"],
    [0, "Blot creates. You approve. That's it."], [1, "Blot grades every Meta ad you run"],
    [1, "Blot reads your Meta ad results for you"], [0, "Blot builds your campaigns for $59"],
    [0, "Find out why your ads aren't working"], [0, "Replicate what's working. Fast."],
  ];

  const FRAME = [
    [1, "Blot gives your Meta spend a straight answer."],
    [0, "Campaigns running"], [0, "Agency retainer"], [0, "Blot AI"], [0, "Active"],
    [0, "~$3,000 / mo"], [0, "You spent the budget. Can you say what it actually bought?"],
  ];

  const tally = (terms, cases) => cases.reduce((acc, [want, text]) => {
    const got = carriesWhatItIs(text, terms) ? 1 : 0;
    if (got === want) return acc;
    return got ? { ...acc, falsePass: [...acc.falsePass, text] } : { ...acc, falseFail: [...acc.falseFail, text] };
  }, { falsePass: [], falseFail: [] });

  it("reads all 32 headlines that have shipped correctly", () => {
    expect(tally(distinctiveTerms(research()), HEADLINES)).toEqual({ falsePass: [], falseFail: [] });
  });

  it("reads every line drawn into a frame correctly", () => {
    expect(tally(distinctiveTerms(research()), FRAME)).toEqual({ falsePass: [], falseFail: [] });
  });
});
