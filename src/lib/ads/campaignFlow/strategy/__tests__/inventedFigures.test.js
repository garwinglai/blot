/**
 * A number in the copy that nothing about this business says.
 *
 * ⚠️ THE GATE DOWNSTREAM AUTHORIZES WHATEVER THIS STEP WRITES. `artDirectAd` builds its
 * `allowedFigures` from `figuresInPrompt(headline, ...)`, and the headline it is handed IS
 * this step's hook — so a figure invented here arrives at the picture already stamped as
 * one of the advertiser's own facts, and the stripper that exists to catch fabrications
 * has nothing to catch.
 *
 * Live 2026-09-24, plan 314c9928, ad 3: the hook read "The last agency quote you got was
 * $3,000 a month." It was lettered into the frame twice — as the headline and as "$3,000 /
 * mo" on a struck-through invoice card — and no gate anywhere objected.
 *
 * ⚠️ AND IT WAS A FACT ABOUT THE READER, not about the market. Not "agencies charge
 * $3,000" but "the quote YOU got". This avatar has really been quoted by agencies, so the
 * reader is the one person who knows it is invented, at the exact moment the product is
 * being auditioned.
 */

import { describe, it, expect } from "vitest";
import { checkAdCopy } from "../checkAdCopy";
import { ownerTyped } from "@/lib/ai/agents/blot/simple/ownerQuote";

const checkAngles = ({ ads, research, transcript = [], offer = null }) => checkAdCopy(ads, research, { offer, typed: ownerTyped(transcript) });
import { figureValue } from "@/lib/ads/creative/figures";

const ad = (over = {}) => ({
  angle: "Agency-level results without the agency bill", angle_strategy: "cost_value",
  buyer_reason: "paying a retainer", awareness: "solution_aware",
  hook: "Agency work without the agency bill",
  primary_text: "Blot gives you an agency's strategy for $59 a month. Start free.",
  headline: "Agency-level Meta ads for $59/mo", description: "Start free",
  creative_source: "generate", asset_id: null, ...over,
});

// What the record looks like for a business whose price is known: stored formatted.
const research = {
  sections: {
    brand: { business: { name: "Blot" } },
    product: { price_display: "$59.00", title: "Blot" },
  },
};

const check = (over, opts = {}) => checkAngles({ ads: [ad(over)], research, transcript: [], ...opts })
  .filter((e) => e.includes("in front of the reader"));

describe("a figure the advertiser does not have", () => {
  it("sends back the invented one, naming it", () => {
    const [err] = check({ hook: "The last agency quote you got was $3,000 a month." });
    expect(err).toContain("Ad 1 puts \"$3,000\"");
    expect(err).toContain("nothing about this business says that number");
  });

  /**
   * ⚠️ AND IT OFFERS THE REAL ONES. A gate that only refuses gets satisfied by deleting
   * the sentence; one that names what is available gets satisfied by fixing the claim.
   */
  it("hands back the figures they really have", () => {
    const [err] = check({ hook: "Agencies charge 40% of your spend." });
    expect(err).toContain("$59.00");
    expect(err).toContain("Use a figure they actually have");
  });

  it("catches it in any of the four copy fields", () => {
    expect(check({ hook: "Cut your cost 60%" })).toHaveLength(1);
    expect(check({ primary_text: "Blot does it for 3.4x less." })).toHaveLength(1);
    expect(check({ headline: "Save $2,400 a year" })).toHaveLength(1);
    expect(check({ description: "20% off" })).toHaveLength(1);
  });

  it("says nothing about an ad carrying no figure at all", () => {
    expect(check({
      hook: "You didn't start a company to babysit Meta ads.",
      primary_text: "Blot plans, builds and runs your Meta campaigns. You approve, it does the rest.",
      headline: "Blot runs your Meta ads for you", description: "Start free",
    })).toEqual([]);
  });
});

/**
 * ⚠️ THE HALF THAT DECIDES WHETHER THIS IS SAFE TO SHIP. Owner call 2026-09-23: the flow
 * is over-gated. A check that flags this advertiser's own price would fire on nearly every
 * good ad, and the step would loop — which is the expensive failure this dogfood already
 * paid for once.
 */
describe("what it must never flag", () => {
  /**
   * ⚠️ ONE PRICE, TWO SPELLINGS. The product row stores `price_display: "$59.00"` and no
   * ad writes it that way. Comparing the raw keys would call this advertiser's own price
   * a number they do not have.
   */
  it("accepts their own price however it is written", () => {
    expect(check({})).toEqual([]);
    expect(check({ headline: "Agency-level Meta ads for $59" })).toEqual([]);
    expect(figureValue("$59.00")).toBe(figureValue("$59"));
  });

  it("accepts a figure from the offer the owner agreed to", () => {
    expect(check({ hook: "30% off your first month" }, { offer: "30% off the first month" })).toEqual([]);
  });

  it("accepts a figure the owner typed in this conversation", () => {
    const transcript = [{ role: "user", content: "the agencies I talked to all quoted me around $3,000 a month" }];
    expect(check({ hook: "The last agency quote you got was $3,000 a month." }, { transcript })).toEqual([]);
  });

  /**
   * ⚠️ `ownerWords` NORMALIZES THE DOLLAR SIGN AWAY — it strips every non-alphanumeric
   * character, which is right for the quote gates and fatal here. The raw text is a
   * separate read for exactly this reason.
   */
  it("reads the owner's punctuation, not the normalized form", () => {
    const transcript = [{ role: "user", content: "we charge $1,299 for the annual plan" }];
    expect(check({ headline: "The annual plan is $1,299" }, { transcript })).toEqual([]);
  });

  it("accepts a figure that is on their own website", () => {
    const withPage = {
      sections: { ...research.sections, page: { url: "https://blot.dev", copy: "Agencies want $3,000 a month. Blot is $59." } },
    };
    const errs = checkAngles({ ads: [ad({ hook: "Agencies want $3,000 a month." })], research: withPage, transcript: [] });
    expect(errs.filter((e) => e.includes("in front of the reader"))).toEqual([]);
  });

  /**
   * ⚠️ A FIGURE IS MONEY, A PERCENTAGE OR A MULTIPLE, and nothing else. Day counts, ad
   * counts and times of day are numbers an ad says constantly and no reader is misled by.
   * Widening past `figuresIn` is how this becomes the over-gating it was written against.
   */
  it("leaves every number that is not a figure alone", () => {
    expect(check({ hook: "Live in 7 days", primary_text: "Blot runs 3 ad sets for you around the clock, 24/7." })).toEqual([]);
  });

  /**
   * ⚠️ OUR BENCHMARKS ARE NOT THEIR FACTS. A modelled cost per result sits on the same
   * research record, and admitting it would let an ad print a number we invented for
   * planning as though the advertiser had earned it.
   */
  it("does not let a modelled benchmark authorize a claim", () => {
    const withEconomics = {
      sections: { ...research.sections, economics: { options: [{ projected: { display: "$94.00" } }] } },
    };
    const errs = checkAngles({ ads: [ad({ headline: "Leads for $94" })], research: withEconomics, transcript: [] });
    expect(errs.some((e) => e.includes("\"$94\""))).toBe(true);
  });
});

describe("the value fold", () => {
  it("folds the ways one amount gets written", () => {
    expect(figureValue("$3,000")).toBe(figureValue("$3k"));
    expect(figureValue("20%")).toBe(figureValue("20 %"));
    expect(figureValue("4.2x")).toBe(figureValue("4.20x"));
  });

  // Kind-prefixed, so a percentage and a price of the same magnitude never vouch for
  // each other: "$50" on the record must not authorize "50%" in the copy.
  it("keeps different kinds of figure apart", () => {
    expect(figureValue("$50")).not.toBe(figureValue("50%"));
    expect(figureValue("50%")).not.toBe(figureValue("50x"));
  });
});

/** Dogfood 2026-10-30: a dash in the read of the owner's own ad refused the strategy five times. */
describe("an ad they run as it is", () => {
  const copy = { primary_text: "Try it free for 7 days.", headline: "Your ads, remembered", description: "Start free" };
  it("is judged only on the copy Blot writes for it, never on what their picture already says", () => {
    const theirs = { ...copy, creative_source: "owner_asset", angle: "your first campaign — drafted; you approve", hook: "Drafted — approve" };
    expect(checkAdCopy([theirs], { sections: {} }).join(" ")).not.toMatch(/em dash/);
    const blots = { ...copy, creative_source: "generate", angle: "your first campaign — drafted", hook: "Drafted" };
    expect(checkAdCopy([blots], { sections: {} }).join(" ")).toMatch(/em dash/);
    expect(checkAdCopy([{ ...theirs, headline: "Ads; remembered" }], { sections: {} }).join(" ")).toMatch(/headline uses an em dash/);
  });
});
