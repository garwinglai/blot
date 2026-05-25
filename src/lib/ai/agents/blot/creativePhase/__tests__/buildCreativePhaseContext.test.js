import { describe, it, expect, vi } from "vitest";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";

function makeSupabase({ reviews = [], learnings = [] } = {}) {
  return {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        limit() {
          if (table === "product_reviews") return Promise.resolve({ data: reviews, error: null });
          if (table === "product_learnings") return Promise.resolve({ data: learnings, error: null });
          return Promise.resolve({ data: [], error: null });
        },
      };
    },
  };
}

describe("buildCreativePhaseContext", () => {
  it("throws when supabase + userId missing", async () => {
    await expect(buildCreativePhaseContext({})).rejects.toThrow(/supabase \+ userId required/);
  });

  it("flags all expected gaps when sources are empty", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: { id: "p1", plan_data: {} },
      product: null,
    });
    expect(ctx.gaps).toEqual(
      expect.arrayContaining([
        "no_reviews", "first_campaign", "no_scraped_pages",
        "sparse_brand_voice", "no_product_description", "no_assets",
      ]),
    );
    expect(ctx.voice_anchors).toEqual([]);
  });

  it("orders voice_anchors highest authority first", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase({
        reviews: [{
          rating: 5, body: "This is a real review with enough length to count as signal.",
          reviewed_at: "2026-05-20", reviewer_verified: true,
        }],
      }),
      userId: "u1",
      brandKit: {
        brand_voice: ["confident", "warm"],
        brand_voice_examples: ["You're going to love this.", "Built for people who care."],
        scraped_pages: ["https://example.com/about"],
        assets: [{ id: "a1", source_url: "https://x" }],
      },
      plan: { id: "p1", plan_data: {} },
      product: { id: "prod1", title: "Widget", description: "A widget that helps you focus." },
    });

    const types = ctx.voice_anchors.map((a) => a.type);
    expect(types[0]).toBe("brand_voice_examples");
    expect(types).toContain("reviews");
    expect(types).toContain("product_description");
    expect(types[types.length - 1]).toBe("brand_voice");
  });

  it("computes budget_math when proposed is provided", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: {},
      plan: { id: "p1", plan_data: {} },
      proposed: { ad_count: 2, daily_budget_cents: 20000, target_cpa_cents: 2000 },
    });
    expect(ctx.budget_math.status).toBe("supports");
    expect(ctx.budget_math.days_per_ad).toBeGreaterThan(0);
  });

  it("returns null budget_math when proposed is absent", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(), userId: "u1", brandKit: {}, plan: null,
    });
    expect(ctx.budget_math).toBeNull();
  });
});
