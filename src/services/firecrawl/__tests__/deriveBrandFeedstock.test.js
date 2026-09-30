import { describe, it, expect } from "vitest";
import { mergeFeedstock, FeedstockResultSchema, __test__ } from "../deriveBrandFeedstock";

const { buildFeedstockUserPrompt, readablePageText, _emptyResult, PAGE_CHAR_CAP } = __test__;

describe("mergeFeedstock", () => {
  it("returns existing unchanged when derived is declined", () => {
    const existing = { positioning_notes: "Premium", brand_voice_examples: ["x"] };
    const out = mergeFeedstock(existing, { declined: true });
    expect(out).toBe(existing);
  });

  it("deduplicates list fields (case-insensitive)", () => {
    const existing = { brand_voice_examples: ["Just do it."] };
    const derived = { declined: false, brand_voice_examples: ["just do it.", "Run."] };
    const out = mergeFeedstock(existing, derived);
    expect(out.brand_voice_examples).toEqual(["Just do it.", "Run."]);
  });

  it("preserves existing positioning_notes when present (never overwrites user value)", () => {
    const existing = { positioning_notes: "User wrote this." };
    const derived = { declined: false, positioning_notes: "LLM wrote this." };
    expect(mergeFeedstock(existing, derived).positioning_notes).toBe("User wrote this.");
  });

  it("uses derived positioning_notes when existing is empty", () => {
    const derived = { declined: false, positioning_notes: "LLM wrote this." };
    expect(mergeFeedstock({ positioning_notes: "" }, derived).positioning_notes).toBe("LLM wrote this.");
  });

  it("caps brand_voice_examples at 5", () => {
    const derived = {
      declined: false,
      brand_voice_examples: Array.from({ length: 8 }, (_, i) => `voice ${i}`.repeat(2)),
    };
    const out = mergeFeedstock({}, derived);
    expect(out.brand_voice_examples.length).toBeLessThanOrEqual(5);
  });

  it("drops empty / whitespace-only entries from arrays", () => {
    const derived = { declined: false, brand_voice_examples: ["valid", "  ", "", "another"] };
    expect(mergeFeedstock({}, derived).brand_voice_examples).toEqual(["valid", "another"]);
  });

  it("returns exactly the two feedstock fields, and none of the retired buyer ones", () => {
    const derived = { declined: false, pain_points: ["x"], use_cases: ["y"], brand_story: "z" };
    const out = mergeFeedstock({ pain_points: ["old"] }, derived);
    expect(Object.keys(out).sort()).toEqual(["brand_voice_examples", "positioning_notes"]);
  });
});

describe("the retired buyer fields", () => {
  const RETIRED = ["pain_points", "use_cases", "brand_story"];

  it("are not asked for in the schema", () => {
    for (const key of RETIRED) expect(FeedstockResultSchema.shape).not.toHaveProperty(key);
  });

  it("are not asked for in the system prompt", () => {
    for (const key of RETIRED) expect(__test__.SYSTEM_PROMPT).not.toContain(key);
  });

  it("are not returned, even when a model sends them anyway", () => {
    const out = __test__._shape({ pain_points: ["x"], use_cases: ["y"], brand_story: "z" });
    for (const key of RETIRED) expect(out).not.toHaveProperty(key);
    const empty = _emptyResult({ decline_reason: "no content" });
    for (const key of RETIRED) expect(empty).not.toHaveProperty(key);
  });
});

describe("buildFeedstockUserPrompt", () => {
  it("includes brand name + industry block", () => {
    const out = buildFeedstockUserPrompt({
      brand_name: "Acme",
      industry: "skincare",
      scraped_pages: [{ url: "https://x", markdown: "hello" }],
    });
    expect(out).toMatch(/Acme/);
    expect(out).toMatch(/skincare/);
  });

  it("caps scraped pages at 6", () => {
    const pages = Array.from({ length: 20 }, (_, i) => ({
      url: `https://p${i}`, markdown: `content ${i}`,
    }));
    const out = buildFeedstockUserPrompt({ scraped_pages: pages });
    expect((out.match(/https:\/\/p\d+/g) || []).length).toBeLessThanOrEqual(6);
  });

  it(`truncates large markdown blocks to ${PAGE_CHAR_CAP} chars`, () => {
    const big = `${"x".repeat(200)}\n`.repeat(200);
    const out = buildFeedstockUserPrompt({
      scraped_pages: [{ url: "https://x", markdown: big }],
    });
    const block = out.split("### https://x\n")[1].split("\n\n## ")[0];
    expect(block.length).toBeLessThanOrEqual(PAGE_CHAR_CAP);
  });

  /**
   * ⚠️ The regression this file exists for. See PAGE_CHAR_CAP: the cap used to
   * bite raw markdown, so on a storefront it spent its whole budget on the
   * country selector and the model declined on a site that was full of copy.
   */
  it("reaches page copy that sits behind thousands of characters of chrome", () => {
    const chrome = Array.from(
      { length: 120 },
      (_, i) => `- ![](https://cdn.shopify.com/static/images/flags/c${i}.svg?width=38)\n     Country ${i} - EUR\n     €`,
    ).join("\n\n");
    const markdown = `[My Wishlist](https://x/#wishlist)\n\n${chrome}\n\n## About\n\nMachine-washable flats made from recycled plastic bottles.`;
    expect(markdown.length).toBeGreaterThan(8000);

    const out = buildFeedstockUserPrompt({
      scraped_pages: [{ url: "https://x", markdown }],
    });
    expect(out).toMatch(/recycled plastic bottles/);
  });

  it("drops a page that cleans down to nothing rather than listing it as empty", () => {
    const out = buildFeedstockUserPrompt({
      scraped_pages: [
        { url: "https://empty", markdown: "[a](https://x)\n\n![](https://y.png)" },
        { url: "https://real", markdown: "We make machine-washable flats." },
      ],
    });
    expect(out).not.toMatch(/https:\/\/empty/);
    expect(out).toMatch(/machine-washable flats/);
  });

  it("drops an empty page whose URL alone is long", () => {
    const url = `https://shop.example.com/collections/${"segment/".repeat(8)}`;
    const out = buildFeedstockUserPrompt({
      scraped_pages: [{ url, markdown: "![](https://cdn/x.png)" }],
    });
    expect(out).not.toMatch(/segment/);
    expect(out).toMatch(/no scraped content/i);
  });
});

describe("readablePageText", () => {
  it("drops images entirely, alt text included", () => {
    const out = readablePageText("![The Point III in Cherry](https://cdn/x.jpg?v=1&w=100)");
    expect(out).toBe("");
  });

  it("keeps a link's label and drops its target", () => {
    const out = readablePageText("[SHOP NEW CLOGS](https://rothys.com/pages/meet-our-clogs)");
    expect(out).toBe("SHOP NEW CLOGS");
  });

  it("keeps the label of a link whose text spans lines, as Firecrawl emits cards", () => {
    const out = readablePageText("[Meet The New Après Clog.\\\n\\\nSHOP NOW](https://x/clogs)");
    expect(out).toMatch(/Meet The New Après Clog/);
    expect(out).not.toMatch(/https/);
  });

  it("unwraps an image nested inside a link without leaving syntax behind", () => {
    const out = readablePageText("[![Fritos image](https://cdn/f.webp)\\\nFritos](https://snacks.com/all-snacks?brand=fritos)");
    expect(out).toBe("Fritos");
    expect(out).not.toMatch(/[[\]()]/);
  });

  it("collapses lines the page repeats (promo banners, nav, footer)", () => {
    const out = readablePageText("Free Shipping & Easy Returns\nBuy now\nFree Shipping & Easy Returns\nfree shipping & easy returns");
    expect(out).toBe("Free Shipping & Easy Returns\nBuy now");
  });

  /**
   * ⚠️ Headlines are short, and a headline is where the voice lives.
   * "CELEBRATE FLAVOR®" is the best voice example snacks.com has.
   */
  it("keeps short headline lines", () => {
    expect(readablePageText("CELEBRATE FLAVOR®")).toBe("CELEBRATE FLAVOR®");
  });

  it("drops a bare URL left by an unlinked asset path", () => {
    expect(readablePageText("https://cdn.shopify.com/s/files/1/0877/x.jpg")).toBe("");
  });

  it("survives null and undefined", () => {
    expect(readablePageText(null)).toBe("");
    expect(readablePageText(undefined)).toBe("");
  });

  it("handles empty content gracefully", () => {
    const out = buildFeedstockUserPrompt({});
    expect(out).toMatch(/no scraped content/i);
  });

  it("includes review excerpts when provided", () => {
    const out = buildFeedstockUserPrompt({
      scraped_pages: [],
      review_excerpts: ["This serum saved my skin.", "Best product I've tried."],
    });
    expect(out).toMatch(/saved my skin/);
  });

  it("caps review excerpts at 30", () => {
    const reviews = Array.from({ length: 50 }, (_, i) => `review ${i}`);
    const out = buildFeedstockUserPrompt({ scraped_pages: [], review_excerpts: reviews });
    const matches = (out.match(/review \d+/g) || []).length;
    expect(matches).toBeLessThanOrEqual(30);
  });
});

describe("_emptyResult", () => {
  it("returns declined=true with reason", () => {
    const r = _emptyResult({ decline_reason: "no content" });
    expect(r.declined).toBe(true);
    expect(r.decline_reason).toBe("no content");
    expect(r.brand_voice_examples).toEqual([]);
  });
});

/**
 * ⚠️ THIS IS THE TEST FOR A BUG THAT REACHED PRODUCTION AND LOOKED LIKE A
 * DIFFERENT BUG ENTIRELY. Live on nike.com, 2026-09-06, the schema rejected what
 * the model returned — twice, across two providers, after nineteen seconds — and
 * the owner saw "We couldn't pull these from your site: brand voice examples,
 * positioning" over an empty section. Nothing was wrong with their
 * website and nothing in the logs said "schema" unless you went looking.
 *
 * The rules are the ones written at the top of auditLandingPage's schema. These
 * assertions are here so this file cannot quietly forget them a second time.
 */
describe("FeedstockResultSchema takes what the model gives it", () => {
  const full = {
    declined: false,
    decline_reason: null,
    positioning_notes: "Premium performance rather than budget basics.",
    brand_voice_examples: ["Just do it."],
    reasoning: null,
  };

  it("accepts a voice example far past the old 280 character cap", () => {
    // The cap rejected the WHOLE object, so one long quote cost all five of
    // them and the positioning.
    const long = { ...full, brand_voice_examples: ["x".repeat(600)] };
    expect(FeedstockResultSchema.safeParse(long).success).toBe(true);
  });

  it("accepts more list entries than the old .max() allowed", () => {
    const many = { ...full, brand_voice_examples: Array.from({ length: 30 }, (_, i) => `p${i}`) };
    expect(FeedstockResultSchema.safeParse(many).success).toBe(true);
  });

  it("accepts a voice example shorter than the old .min(10)", () => {
    // Short verbatim quotes are exactly what a brand like this hands you.
    expect(FeedstockResultSchema.safeParse({ ...full, brand_voice_examples: ["Run."] }).success).toBe(true);
  });

  it("marks no field optional, because one optional field fails the whole call", () => {
    // The structured-output modes these tiers route through require `required`
    // to list every property. `.nullable()` is how a value can be absent.
    const optional = Object.entries(FeedstockResultSchema.shape)
      .filter(([, field]) => field.isOptional())
      .map(([name]) => name);
    expect(optional, `these are optional and must be .nullable() instead: ${optional.join(", ")}`).toEqual([]);
  });
});

describe("_shape clamps instead of rejecting", () => {
  const { _shape } = __test__;

  it("truncates an over-long voice example and keeps the others", () => {
    const out = _shape({
      declined: false,
      brand_voice_examples: ["x".repeat(600), "Just do it.", "Run."],
    });
    expect(out.brand_voice_examples).toHaveLength(3);
    expect(out.brand_voice_examples[0].length).toBe(280);
    expect(out.brand_voice_examples[1]).toBe("Just do it.");
  });

  it("caps each list at its maximum", () => {
    const out = _shape({ brand_voice_examples: Array.from({ length: 30 }, (_, i) => `line ${i}`) });
    expect(out.brand_voice_examples).toHaveLength(5);
  });

  it("drops blank entries rather than throwing the object away", () => {
    const out = _shape({ brand_voice_examples: ["", "   ", "a", "running in the rain"] });
    expect(out.brand_voice_examples).toEqual(["running in the rain"]);
  });

  it("survives a null or malformed object", () => {
    expect(() => _shape(null)).not.toThrow();
    expect(_shape(null)).toMatchObject({ declined: false, brand_voice_examples: [], positioning_notes: "" });
    expect(_shape({ brand_voice_examples: "not an array" }).brand_voice_examples).toEqual([]);
  });
});
