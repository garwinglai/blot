import { describe, it, expect } from "vitest";
import { mergeFeedstock, FeedstockResultSchema, __test__ } from "../deriveBrandFeedstock";

const { buildFeedstockUserPrompt, _emptyResult } = __test__;

describe("mergeFeedstock", () => {
  it("returns existing unchanged when derived is declined", () => {
    const existing = { pain_points: ["x"], brand_story: "story" };
    const out = mergeFeedstock(existing, { declined: true });
    expect(out).toBe(existing);
  });

  it("deduplicates list fields (case-insensitive)", () => {
    const existing = { pain_points: ["Dry skin"] };
    const derived = { declined: false, pain_points: ["dry skin", "Redness flare"] };
    const out = mergeFeedstock(existing, derived);
    expect(out.pain_points).toEqual(["Dry skin", "Redness flare"]);
  });

  it("preserves existing brand_story when present (never overwrites user value)", () => {
    const existing = { brand_story: "User wrote this." };
    const derived = { declined: false, brand_story: "LLM wrote this." };
    const out = mergeFeedstock(existing, derived);
    expect(out.brand_story).toBe("User wrote this.");
  });

  it("uses derived brand_story when existing is empty", () => {
    const existing = { brand_story: "" };
    const derived = { declined: false, brand_story: "LLM wrote this." };
    const out = mergeFeedstock(existing, derived);
    expect(out.brand_story).toBe("LLM wrote this.");
  });

  it("caps pain_points at MAX_PAIN_POINTS (8)", () => {
    const derived = {
      declined: false,
      pain_points: Array.from({ length: 12 }, (_, i) => `p${i}`),
    };
    const out = mergeFeedstock({}, derived);
    expect(out.pain_points.length).toBeLessThanOrEqual(8);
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
    const derived = {
      declined: false,
      pain_points: ["valid", "  ", "", "another"],
    };
    const out = mergeFeedstock({}, derived);
    expect(out.pain_points).toEqual(["valid", "another"]);
  });

  it("never returns undefined keys (always shape-stable)", () => {
    const out = mergeFeedstock({}, { declined: false });
    expect(out).toHaveProperty("pain_points");
    expect(out).toHaveProperty("use_cases");
    expect(out).toHaveProperty("brand_story");
    expect(out).toHaveProperty("positioning_notes");
    expect(out).toHaveProperty("brand_voice_examples");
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

  it("truncates large markdown blocks to 4000 chars", () => {
    const big = "x".repeat(10000);
    const out = buildFeedstockUserPrompt({
      scraped_pages: [{ url: "https://x", markdown: big }],
    });
    // The whole prompt is bigger than 4000 due to headers, but no single
    // markdown block should exceed 4000.
    const blockSize = (out.match(/x{4000,}/g) || [])[0]?.length || 0;
    expect(blockSize).toBeLessThanOrEqual(4000);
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
    expect(r.pain_points).toEqual([]);
  });
});

/**
 * ⚠️ THIS IS THE TEST FOR A BUG THAT REACHED PRODUCTION AND LOOKED LIKE A
 * DIFFERENT BUG ENTIRELY. Live on nike.com, 2026-09-06, the schema rejected what
 * the model returned — twice, across two providers, after nineteen seconds — and
 * the owner saw "We couldn't pull these from your site: brand voice examples,
 * positioning" over an empty Your Buyer section. Nothing was wrong with their
 * website and nothing in the logs said "schema" unless you went looking.
 *
 * The rules are the ones written at the top of auditLandingPage's schema. These
 * assertions are here so this file cannot quietly forget them a second time.
 */
describe("FeedstockResultSchema takes what the model gives it", () => {
  const full = {
    declined: false,
    decline_reason: null,
    pain_points: ["shoes that wear out before the season ends"],
    use_cases: ["training on pavement in the rain"],
    brand_story: "A track coach and a runner started it in a garage.",
    positioning_notes: "Premium performance rather than budget basics.",
    brand_voice_examples: ["Just do it."],
    reasoning: null,
  };

  it("accepts a voice example far past the old 280 character cap", () => {
    // The cap rejected the WHOLE object, so one long quote cost all five of
    // them, both lists, the story and the positioning.
    const long = { ...full, brand_voice_examples: ["x".repeat(600)] };
    expect(FeedstockResultSchema.safeParse(long).success).toBe(true);
  });

  it("accepts more list entries than the old .max() allowed", () => {
    const many = { ...full, pain_points: Array.from({ length: 30 }, (_, i) => `p${i}`) };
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
    const out = _shape({ pain_points: Array.from({ length: 30 }, (_, i) => `pain ${i}`) });
    expect(out.pain_points).toHaveLength(8);
  });

  it("drops blank entries rather than throwing the object away", () => {
    const out = _shape({ use_cases: ["", "   ", "a", "running in the rain"] });
    expect(out.use_cases).toEqual(["running in the rain"]);
  });

  it("survives a null or malformed object", () => {
    expect(() => _shape(null)).not.toThrow();
    expect(_shape(null)).toMatchObject({ declined: false, pain_points: [], brand_story: "" });
    expect(_shape({ pain_points: "not an array" }).pain_points).toEqual([]);
  });
});
