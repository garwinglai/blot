import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { productBlock, sharedWords } from "../competitorResearch";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * The product a run is scoped to has to be the thing that gets searched.
 *
 * ⚠️ THIS FAILED SILENTLY FOR AS LONG AS THE FEATURE EXISTED, and the failure was
 * invisible from the outside: the run worked, the report was real, the rivals
 * were genuinely advertising — they were just competitors for a DIFFERENT
 * product. Measured live on Lollidaystudio (flowers, balloons, backdrops, all in
 * Atlanta): scoping to "flower service" returned "Atlanta balloon installation",
 * "Atlanta backdrop rental", "Atlanta event styling" — word for word what naming
 * NO product returned. The product was not weighted lightly, it was inert.
 *
 * The cause was concatenation: `[product.title, business_description].join(". ")`
 * put the scope two words into a two-hundred-character blurb with nothing marking
 * it as the subject.
 */
describe("productBlock", () => {
  it("is null when there is no product, so an unscoped run keeps the old prompt", () => {
    expect(productBlock(null)).toBeNull();
    expect(productBlock({})).toBeNull();
    expect(productBlock({ description: "no title" })).toBeNull();
  });

  it("names the title on its own line", () => {
    expect(productBlock({ title: "flower service" })).toBe("  flower service");
  });

  it("carries the type beside the title, because a two-word title is not a trade", () => {
    expect(productBlock({ title: "flower service", product_type: "Floral" }))
      .toBe("  flower service (Floral)");
  });

  /**
   * ⚠️ THE DESCRIPTION IS WHAT SEPARATES A FLORIST FROM A FLOWER DELIVERY SERVICE.
   * An owner typing "flower service" has named the trade and nothing else.
   */
  it("adds the description, collapsed and capped", () => {
    const out = productBlock({
      title: "flower service",
      description: "  Custom floral\n\n  installations   for weddings. ",
    });
    expect(out).toBe("  flower service\n  Custom floral installations for weddings.");
    const long = productBlock({ title: "x", description: "y".repeat(900) });
    expect(long.split("\n")[1].trim()).toHaveLength(400);
  });

  it("skips an empty description rather than leaving a blank line", () => {
    expect(productBlock({ title: "x", description: "   " })).toBe("  x");
  });
});

describe("the term picker scopes to the product", () => {
  const engine = read("services/onboarding/competitorResearch.js");
  const stream = read("services/research/runResearch.js");
  const route = read("app/api/research/runs/route.js");

  /**
   * ⚠️ THE PRODUCT LEADS THE PROMPT. Order is what the model commits to first,
   * and the old shape buried the scope inside the context.
   */
  it("puts the product above the business, and says which is which", () => {
    expect(engine).toContain("Find the other brands advertising THIS:");
    expect(engine).toContain("for CONTEXT ONLY");
    expect(engine).toContain("0. THE PRODUCT AT THE TOP IS THE SCOPE. THE BUSINESS DESCRIPTION IS NOT.");
    // The scope block comes before the business fields in the prompt string.
    expect(engine.indexOf("${scope}")).toBeLessThan(engine.indexOf("Name: ${a.business_name"));
  });

  /**
   * ⚠️ THE CITY AND THE TRADE VOCABULARY STILL COME FROM THE BRAND. Dropping the
   * business context entirely would lose the geography, and a Denver studio
   * competes with Denver studios — measured: "reformer pilates classes" returns
   * equipment brands, "Denver reformer pilates" returns local studios.
   */
  it("keeps the business description in the prompt as context", () => {
    expect(engine).toContain('${scope ? "Everything they do" : "What they sell"}');
    expect(engine).toContain("Take the CITY and the trade VOCABULARY from the business");
  });

  /** Concatenation was the bug. It must not come back. */
  it("no longer glues the product onto the front of the description", () => {
    expect(stream).not.toContain("[product?.title, data?.business_description]");
    expect(stream).toContain("business_description: data?.business_description || null,");
    expect(stream).toContain("product,");
  });

  /** The title alone is often two words, so the picker needs more than the title. */
  it("loads the fields the picker actually reads", () => {
    expect(route).toContain('.select("id, title, product_type, description")');
  });

  /** A scoped run that loses its model call must not widen to the whole catalogue. */
  it("falls back to the product before the brand blurb", () => {
    expect(engine).toContain("const fallback = product?.title || searchKeyword(brand);");
  });
});

/**
 * ⚠️ THE CITY CAN EMPTY A SEARCH COMPLETELY, AND RULE 8 USED TO REQUIRE IT IN
 * EVERY TERM. The Ad Library matches literally, so a trade whose vendors do not
 * run local ads returns nothing at all with a place attached. Measured in
 * Atlanta on 2026-09-01:
 *     "Atlanta floral installations"  →  1 ad,  1 advertiser
 *     "Atlanta floral arrangements"   → 10 ads, 1 clearing the 2-ad bar
 *     "florist"                       → 30 ads, 17 advertisers
 *     "custom floral arrangements"    → 28 ads, 22 advertisers
 * And the same city is right for the trade next door: "Atlanta party rentals"
 * returned 30 ads across 9 real local vendors. So the city is a hedge, not a
 * rule: most terms carry it, one does not.
 */
describe("sharedWords", () => {
  /**
   * The engine never receives the location as a field — it only ever appears
   * inside a brand description — so the only reliable signal that a whole round
   * was scoped to one place is that every term carried the same word.
   */
  it("finds the word every tried term has in common", () => {
    expect(sharedWords([
      "Atlanta florist", "Atlanta floral arrangements", "Atlanta floral installations",
    ])).toEqual(["atlanta"]);
  });

  it("finds nothing when the terms already vary", () => {
    expect(sharedWords(["Atlanta florist", "custom floral arrangements", "floral installations"]))
      .toEqual([]);
  });

  it("ignores word order, because the Ad Library does", () => {
    expect(sharedWords(["florist Atlanta", "Atlanta floral design"])).toEqual(["atlanta"]);
  });

  it("ignores short words, so 'and' is never the finding", () => {
    expect(sharedWords(["dog and cat beds", "cat and dog mats"]).sort()).toEqual(["cat", "dog"]);
  });

  it("says nothing from one term or none, where there is no constant to report", () => {
    expect(sharedWords(["Atlanta florist"])).toEqual([]);
    expect(sharedWords([])).toEqual([]);
    expect(sharedWords(null)).toEqual([]);
  });
});

describe("the location hedge", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  /** All-or-nothing on the city is what emptied the Atlanta florist search. */
  it("asks for the city in most terms, not every term", () => {
    expect(engine).toContain("put it in MOST terms but not all — leave at least one phrase bare");
    expect(engine).not.toContain("put it in every term");
  });

  /**
   * ⚠️ THE RETRY HAS TO OUTRANK RULE 8 EXPLICITLY. Without saying so, the two
   * argue inside one prompt and the model keeps the city — measured: a retry
   * told only to "drop it" returned two more phrases carrying it.
   */
  it("overrides rule 8 on the retry once the city has already failed", () => {
    expect(engine).toContain("this OVERRIDES rule 8, which has now been tried and has not worked");
    expect(engine).toContain("DROP IT FROM EVERY TERM this round");
  });
});
