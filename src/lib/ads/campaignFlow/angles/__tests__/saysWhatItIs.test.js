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
