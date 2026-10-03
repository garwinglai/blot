import { describe, it, expect } from "vitest";
import { addsNoFigures, keepsQuote } from "../improveFact";

describe("improveFact guards", () => {
  it("allows a rewrite that keeps the figures, refuses one that adds any", () => {
    expect(addsNoFigures("rated 4.8 by 1,200 buyers", "4.8 stars from 1200 buyers")).toBe(true);
    expect(addsNoFigures("lots of happy customers", "Over 500 happy customers")).toBe(false);
    expect(addsNoFigures("ships in 3 days", "Ships in 2 days")).toBe(false);
  });

  it("accepts an exact trim of a quote and refuses a reworded one", () => {
    const q = "Honestly I wore it three days straight and it still looked brand new, love it";
    expect(keepsQuote(q, "I wore it three days straight and it still looked brand new")).toBe(true);
    expect(keepsQuote(q, "Honestly I wore it three days straight... love it")).toBe(true);
    expect(keepsQuote(q, "I wore it for three days and it looked new")).toBe(false);
  });
});
