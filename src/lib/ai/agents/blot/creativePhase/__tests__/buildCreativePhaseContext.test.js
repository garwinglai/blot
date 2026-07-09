import { describe, it, expect, vi } from "vitest";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";

function makeSupabase({ reviews = [], learnings = [], productDescription = null } = {}) {
  return {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        maybeSingle() {
          if (table === "products") return Promise.resolve({ data: { description: productDescription }, error: null });
          return Promise.resolve({ data: null, error: null });
        },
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

  it("grounds on the live product description when the plan snapshot lacks one", async () => {
    // Regression: plan snapshots predate description capture, so the product
    // arg has no description. The live products-table value must be merged in
    // so copy is grounded in the real product, not category guesswork.
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase({ productDescription: "A 3D-printed jar that holds your pet's whiskers." }),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: { id: "p1", plan_data: {} },
      product: { id: "prod1", title: "Nami Jar", description: null },
    });

    expect(ctx.product.description).toBe("A 3D-printed jar that holds your pet's whiskers.");
    expect(ctx.voice_anchors.map((a) => a.type)).toContain("product_description");
    expect(ctx.gaps).not.toContain("no_product_description");
  });

  it("carries the confirmed offer onto ctx.plan.offer (buyer-facing message only)", async () => {
    // The offer reached the brief + economics but never the ad copy until it
    // rode the creative context. It must arrive curated: description + type +
    // new_customers_only, without the economics (those live on the plan).
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: {
        id: "p1",
        plan_data: {
          objective: "SALES",
          offer: {
            type: "discount_percent",
            description: "20% off sitewide",
            new_customers_only: true,
            margin_impact_pct_points: 20,
            economics: { applied: true, margin_pct: 69 },
          },
        },
      },
      product: null,
    });
    expect(ctx.plan.offer).toEqual({
      type: "discount_percent",
      description: "20% off sitewide",
      new_customers_only: true,
    });
  });

  it("leaves ctx.plan.offer null when the campaign runs no deal", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: { id: "p1", plan_data: { objective: "SALES" } },
      product: null,
    });
    expect(ctx.plan.offer).toBeNull();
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
