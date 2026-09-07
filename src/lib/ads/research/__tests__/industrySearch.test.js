import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { INDUSTRIES } from "@/playbooks/industriesMeta";
import { defaultSearchTerm } from "../industrySearch";

/**
 * ⚠️ WHAT BREAKS HERE IS A SEARCH THAT SILENTLY FINDS LESS. None of this throws:
 * a bad opening term just returns a thinner grid, and the owner reads that as a
 * fact about their market rather than about our query.
 */
describe("the term the search box opens with", () => {
  it("uses the owner's own words, not the industry's name", () => {
    expect(defaultSearchTerm("Technology & SaaS")).toBe("saas");
    expect(defaultSearchTerm("Pets & Animals")).toBe("pet store");
    expect(defaultSearchTerm("Real Estate")).toBe("real estate");
  });

  /**
   * ⚠️ THIS IS THE WHOLE REASON THE MAP EXISTS. `keyword_unordered` matches only
   * ads containing EVERY word, so a three-word industry name is a search for one
   * ad carrying all three — "fitness sports equipment" and "automotive parts
   * accessories" were the phrases that made a market look empty.
   */
  it("never opens on a phrase longer than two words", () => {
    const long = INDUSTRIES
      .map((i) => [i.label, defaultSearchTerm(i.label)])
      .filter(([, term]) => term && term.split(" ").length > 2);
    expect(long, "every extra word narrows the result set").toEqual([]);
  });

  /**
   * ⚠️ A MISSING ENTRY IS A TAB THAT OPENS EMPTY FOR THAT WHOLE INDUSTRY. The map
   * is keyed by id, so adding an industry to the catalog without adding a term
   * here breaks arrival silently — no error, just no ads.
   */
  it("has a term for every industry in the catalog", () => {
    const missing = INDUSTRIES.filter((i) => !defaultSearchTerm(i.label)).map((i) => i.id);
    expect(missing).toEqual([]);
  });

  /**
   * ⚠️ THE BRAND KIT STORES A LABEL, AND OLDER KITS STORE AN OLDER ONE. Resolving
   * through getIndustryByLabel is what keeps a brand that picked "Retail &
   * E-commerce" before the rename from opening on an empty box and no search.
   */
  it("resolves a renamed label, and nothing else", () => {
    expect(defaultSearchTerm("Retail & E-commerce")).toBe("online store");
    expect(defaultSearchTerm("")).toBeNull();
    expect(defaultSearchTerm(null)).toBeNull();
    expect(defaultSearchTerm("Underwater Basket Weaving")).toBeNull();
  });

  /**
   * ⚠️ THE INDUSTRY DROPDOWN AND ITS LABEL-DERIVED QUERY ARE GONE. Leaving the
   * derivation on disk invites someone to wire a search back to it, which is the
   * exact bug this file replaced.
   */
  it("no longer derives a query from the label", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/ads/research/industrySearch.js"), "utf8");
    expect(src).not.toContain("industryQuery");
    expect(src).not.toContain("INDUSTRY_SEARCH_OPTIONS");
  });
});
