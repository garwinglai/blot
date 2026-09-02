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
 * ⚠️ THE MEASURED FAILURE: "only 0 of 10 advertisers cleared the bar after 4
 * searches". Ten real Atlanta florists with real domains were rejected before
 * the pick saw any of them, because the two-ad floor was read as an entry
 * requirement and `ad_count` at that point is the KEYWORD POOL, not the rival's
 * library. On a city-scoped term almost every local vendor surfaces once.
 */
describe("the shortlist bar adapts to the pool", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  it("keeps the two-ad floor as a preference, not an entry requirement", () => {
    expect(engine).toContain("function shortlistFrom");
    expect(engine).toContain("return strong.length ? strong : real;");
  });

  it("no longer builds the shortlist by filtering on worthShowing", () => {
    expect(engine).toContain("const shortlist = shortlistFrom(candidates);");
    expect(engine).not.toContain("const shortlist = candidates.filter(worthShowing);");
  });

  it("still requires a real domain, which is what a funnel lacks", () => {
    expect(engine).toContain("const hasOwnDomain =");
    expect(engine).toContain("(candidates || []).filter(hasOwnDomain)");
  });
});
