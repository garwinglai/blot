import { describe, it, expect } from "vitest";
import { searchGuides } from "../guides/searchIndex";
import { GUIDES } from "../guides/registry";

// The index is derived by walking the guide components, so these tests are
// really asserting that the walk still reaches the text. A primitive that
// starts taking its prose on a new prop would silently drop out of search
// otherwise.
describe("searchGuides", () => {
  it("returns nothing for an empty query", () => {
    expect(searchGuides("")).toEqual([]);
    expect(searchGuides("   ")).toEqual([]);
  });

  it("finds a guide by its nav label and ranks it first", () => {
    const results = searchGuides("credits");
    expect(results[0].slug).toBe("credits");
  });

  it("reaches text inside Steps and Bullets, not just paragraphs", () => {
    // "2 credits a search" lives in a Bullets item in the credits guide.
    const results = searchGuides("credits a search");
    expect(results.some((r) => r.section === "spends")).toBe(true);
  });

  it("lands on the section that matched, with a snippet around it", () => {
    const hit = searchGuides("never expire").find((r) => r.slug === "credits");
    expect(hit.section).toBeTruthy();
    expect(hit.snippet.match).toBe("never");
  });

  it("requires every word in the query", () => {
    expect(searchGuides("credits zzzznope")).toEqual([]);
  });

  it("indexes every guide in the registry", () => {
    const slugs = new Set(GUIDES.map((g) => g.slug));
    for (const slug of slugs) {
      const guide = GUIDES.find((g) => g.slug === slug);
      const results = searchGuides(guide.nav.toLowerCase());
      expect(results.length, `no results for "${guide.nav}"`).toBeGreaterThan(0);
    }
  });
});
