import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { describeCandidate, selfBlock } from "../competitorResearch";

/**
 * ⚠️ THE MEASURED FAILURE. A live run for Blot kept Zapier and Helium 10 —
 * general workflow automation and Amazon seller software — alongside one real
 * rival. The pick had already been given three good peer tests. It could not
 * apply any of them, because it was shown a name, some ad counts and four
 * keyword-matched snippets, and never the domain on either side.
 */

const ad = (over = {}) => ({
  ad_delivery_start_time: new Date(Date.now() - 40 * 86400000).toISOString(),
  media_type: "image",
  ad_creative_bodies: ["Automate your Facebook lead ads end to end"],
  link_domain: "zapier.com",
  ...over,
});

const candidate = (over = {}) => ({
  page_name: "Zapier",
  ad_count: 19,
  ads: [ad()],
  ...over,
});

describe("describeCandidate", () => {
  it("names the domain, which is the fact that separates a rival from a stranger", () => {
    expect(describeCandidate(candidate())).toContain("Zapier (zapier.com)");
  });

  it("prefers a domain already resolved on the brand", () => {
    const line = describeCandidate(candidate({ link_domain: "pages.helium10.com" }));
    expect(line).toContain("(pages.helium10.com)");
  });

  /**
   * ⚠️ OMITTED, NEVER NEGATED. brandDomain returns null for facebook.com and
   * link-in-bios, which is how a business with no website advertises — nine of
   * ten Atlanta florists. "No website" would invite the model to reject exactly
   * the businesses Phase 1 fought to let back in.
   */
  it("says nothing at all when there is no brand domain to show", () => {
    const local = candidate({
      page_name: "Rockcastle Florist",
      ads: [ad({ link_domain: "facebook.com" })],
    });
    const line = describeCandidate(local);
    expect(line).toMatch(/^Rockcastle Florist — /);
    expect(line).not.toMatch(/no website|unknown domain|facebook\.com/i);
  });

  it("still carries the ad counts, run length and copy sample", () => {
    const line = describeCandidate(candidate());
    expect(line).toContain("19 active ads");
    expect(line).toContain("longest running 40 days");
    expect(line).toContain("Automate your Facebook lead ads");
  });

  it("survives an advertiser with no usable copy", () => {
    const line = describeCandidate(candidate({ ads: [ad({ ad_creative_bodies: [] })] }));
    expect(line).toContain("no ad copy");
  });
});

describe("selfBlock", () => {
  const brand = {
    analysis: {
      business_name: "Blot",
      industry: "Advertising software",
      business_description: "An AI media buyer that plans, builds and runs Meta ad campaigns.",
      target_audience: "Owner-operators doing $50k to $200k a month who run their own Meta ads",
    },
  };

  it("says what the business sells, not just what it is called", () => {
    const out = selfBlock({ brand, businessName: "Blot" });
    expect(out).toContain("Name: Blot");
    expect(out).toContain("Category: Advertising software");
    expect(out).toContain("What they sell: An AI media buyer");
    expect(out).toContain("Who buys it: Owner-operators");
  });

  it("falls back to the first thing it does when there is no description", () => {
    const out = selfBlock({
      brand: { analysis: { business_name: "Blot", value_props: ["Your media buyer, on tap"] } },
    });
    expect(out).toContain("What they sell: Your media buyer, on tap");
  });

  it("names the one product a scoped run is about", () => {
    const out = selfBlock({
      brand,
      product: { title: "Campaign autopilot", description: "Builds and launches campaigns." },
    });
    expect(out).toContain("The product being advertised:");
    expect(out).toContain("Campaign autopilot");
  });

  it("collapses whitespace so a scraped description does not break the prompt", () => {
    const out = selfBlock({
      brand: { analysis: { business_name: "A", business_description: "one\n\n  two   three" } },
    });
    expect(out).toContain("What they sell: one two three");
  });

  it("omits a line rather than printing unknown", () => {
    const out = selfBlock({ brand: { analysis: { business_name: "A" } } });
    expect(out).toBe("Name: A");
    expect(out).not.toMatch(/unknown/i);
  });

  it("still names the business when there is no analysis at all", () => {
    expect(selfBlock({ businessName: "Blot" })).toBe("Name: Blot");
    expect(selfBlock({})).toBe("Name: this business");
  });
});

/**
 * ⚠️ ONE DESCRIPTION, GIVEN TO EVERY JUDGE. The pick, the read and the vision
 * check all decide whether a candidate is a peer. Two spellings of who is asking
 * is two gates that can disagree about it.
 */
/**
 * ⚠️ NO KEYWORD MATCH MAY VETO THE MODEL. `advertisesTheThing` filtered brands
 * AFTER the pick and deleted Madgicx — the one real rival in a live three-brand
 * set, 27 ads — because its copy reads like marketing rather than like a search
 * query, while keyword-stuffed personal brands passed. The count is evidence
 * for the read gate now, never a gate of its own.
 */
describe("the keyword count is evidence, not a veto", () => {
  const src = readFileSync(
    join(process.cwd(), "src/services/onboarding/competitorResearch.js"), "utf8",
  );

  it("does not filter brands on a keyword match", () => {
    // The NAME may still appear in the comment explaining why it went; a CALL
    // may not. `advertisesTheThing(` is the thing that must never come back.
    expect(src).not.toMatch(/advertisesTheThing\s*\(/);
    expect(src).not.toMatch(/\.filter\([^)]*onTopicCount/);
  });

  it("hands the whole picked set to both gates", () => {
    expect(src).toMatch(/let shown = brands;/);
  });

  it("puts the count on the read gate's input instead", () => {
    expect(src).toMatch(/onTopicCount\(b\.ads, terms\)/);
    expect(src).toMatch(/mention a phrase that was searched/);
  });

  it("tells the read gate that a low count is not a verdict", () => {
    expect(src).toMatch(/EVIDENCE, NOT A VERDICT/);
  });
});

describe("every judgment step is told the same thing", () => {
  const src = readFileSync(
    join(process.cwd(), "src/services/onboarding/competitorResearch.js"), "utf8",
  );

  it("builds the description once per run", () => {
    expect(src).toMatch(/const selfDesc = selfBlock\(\{ brand, businessName, product \}\)/);
  });

  for (const fn of ["pickCompetitors", "readCompetitors", "visionCheck"]) {
    it(`${fn} takes it rather than a category word`, () => {
      const sig = new RegExp(`async function ${fn}\\(\\{[^}]*\\bself\\b[^}]*\\}`);
      expect(src).toMatch(sig);
      expect(src).not.toMatch(new RegExp(`async function ${fn}\\(\\{[^}]*\\bindustry\\b`));
    });
  }
});
