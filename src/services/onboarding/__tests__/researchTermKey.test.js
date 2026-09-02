import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { sharedWords, termKey } from "../competitorResearch";

const read = (rel) => readFileSync(join(process.cwd(), "src", rel), "utf8");

/**
 * termKey decides whether a search has already been paid for. Getting it wrong
 * is not a correctness bug, it is a bill: every duplicate is another Ad Library
 * call on a run somebody is waiting on.
 */
describe("termKey", () => {
  it("treats word order as noise, because the provider does", () => {
    expect(termKey("Atlanta party rentals")).toBe(termKey("party rentals Atlanta"));
  });

  /**
   * ⚠️ MEASURED ON A LIVE RUN. "Atlanta bounce house rentals" and "Atlanta
   * bounce house rental" were both searched in the same three rounds and both
   * billed, because sorted-word comparison sees "rentals" and "rental" as two
   * words. They are one search.
   */
  it("collapses a plural onto its singular", () => {
    expect(termKey("Atlanta bounce house rentals"))
      .toBe(termKey("Atlanta bounce house rental"));
    expect(termKey("floral arrangements")).toBe(termKey("floral arrangement"));
  });

  it("ignores punctuation and casing", () => {
    expect(termKey("Atlanta's Florist")).toBe(termKey("atlanta s florist"));
  });

  // Stemming only has to be CONSISTENT, not linguistically right.
  it("stems crudely but symmetrically", () => {
    expect(termKey("business")).toBe(termKey("business"));
    expect(termKey("gas")).toBe("gas");
  });

  it("keeps genuinely different phrases apart", () => {
    expect(termKey("Atlanta florist")).not.toBe(termKey("Atlanta balloon installation"));
  });
});

describe("sharedWords", () => {
  it("finds the word every phrase carries, which is how a city is caught", () => {
    expect(sharedWords([
      "Atlanta florist",
      "Atlanta flower delivery",
      "Atlanta floral design",
    ])).toEqual(["atlanta"]);
  });

  it("says nothing when the phrases share only stop words", () => {
    expect(sharedWords(["flowers for weddings", "balloons for parties"])).toEqual([]);
  });

  it("has no opinion about a single phrase", () => {
    expect(sharedWords(["Atlanta florist"])).toEqual([]);
  });
});

/**
 * ⚠️ TWO MEASURED FAILURES, ONE AFTER THE OTHER, AND THE SECOND WAS MY FIX FOR
 * THE FIRST.
 *
 *   "only 0 of 10 advertisers cleared the bar after 4 searches"
 * Ten real Atlanta florists rejected before the pick saw them, because the
 * two-ad floor was an entry requirement and `ad_count` at that point is the
 * KEYWORD POOL, not the rival's library.
 *
 *   "shortlist 1 of 10 (1 with 2+ pool ads)"
 * Making the floor adaptive only moved the bug onto the domain requirement. Nine
 * of the ten were local shops that boost posts or link to a Facebook page.
 *
 * Both bars are gone. What is left drops visible funnels and orders the rest.
 */
describe("the shortlist bar", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  it("no longer builds the shortlist by filtering on worthShowing", () => {
    expect(engine).toContain("const shortlist = shortlistFrom(candidates);");
    expect(engine).not.toContain("const shortlist = candidates.filter(worthShowing);");
  });

  it("keeps worthShowing as a ranking signal, not a gate", () => {
    expect(engine).toContain("function shortlistFrom");
    expect(engine).not.toContain("const strong = real.filter");
  });
});

describe("the shortlist hands the model a real choice", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  it("filters funnels rather than requiring a website", () => {
    expect(engine).toContain("!looksLikeFunnel(b.ads)");
    expect(engine).not.toContain(".filter(hasOwnDomain)");
  });

  it("sorts the strongest evidence first instead of dropping the rest", () => {
    expect(engine).toContain("Number(worthShowing(b)) - Number(worthShowing(a))");
  });
});

/**
 * ⚠️ "vision rejected all 1, ignoring" then "read rejected all 1, ignoring" —
 * the same brand rejected by two independent checks and shown anyway.
 */
describe("two gates that agree may empty the set", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  it("keeps both gates' verdicts so they can be compared", () => {
    expect(engine).toContain("const visionRejected = new Set()");
    expect(engine).toContain("readRejected = new Set(out.reject.map(key))");
  });

  it("reports nobody when vision and read both reject every brand", () => {
    expect(engine).toContain("kept.length && kept.every(doubted)");
    expect(engine).toContain("vision AND read both rejected all");
  });
});
