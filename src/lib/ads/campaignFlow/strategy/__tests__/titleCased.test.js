/**
 * A headline in Title Case reads as a slogan, not a sentence (regenerate trial 2026-10-02:
 * "Your Creative Wore Out. Ship It."). Names are capitals by right.
 */
import { describe, it, expect } from "vitest";
import { titleCased } from "../checkAdCopy";

const name = (i) => `Ad ${i + 1}`;
const research = { sections: { product: { title: "Merino Wool Runners" }, brand: { business: { name: "Northgate Studio" } } } };
const check = (headline) => titleCased([{ headline }], name, research);

describe("titleCased", () => {
  it("sends back a Title Case headline", () => {
    expect(check("Your Creative Wore Out. Ship It.")[0]).toMatch(/Ad 1's headline is in Title Case/);
    expect(check("Run Your Meta Ads By Chatting")).toHaveLength(1);
  });
  it("passes a sentence, with names in it", () => {
    expect(check("Fresh Meta creative, every month")).toEqual([]);
    expect(check("Merino Wool Runners in Dark Grey")).toEqual([]);
    expect(check("Book a Northgate Studio shoot day")).toEqual([]);
    expect(check("Done by 9")).toEqual([]);
  });
});

describe("inventedCounts", async () => {
  const { inventedCounts } = await import("../checkAdCopy");
  const facts = { sections: { facts: { detail: ["20 ads from one photo in 10 minutes"] } } };
  it("sends back a count nothing gives", () => {
    expect(inventedCounts([{ picture: "a notification: Blot reviewed your 3 live campaigns" }], facts, "", name)[0]).toMatch(/"3 live campaigns"/);
  });
  it("passes a count the business has, or the owner typed, and labels and dates", () => {
    expect(inventedCounts([{ hook: "1 photo in. 20 ads out." }], facts, "", name)).toEqual([]);
    expect(inventedCounts([{ picture: "a card: 5 new leads" }], facts, "we got 5 leads", name)).toEqual([]);
    expect(inventedCounts([{ picture: "Pause ad set 2, 7 May" }], facts, "", name)).toEqual([]);
  });
});
