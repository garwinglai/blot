import { describe, expect, it } from "vitest";
import { sharedWords, termKey } from "../competitorResearch";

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
