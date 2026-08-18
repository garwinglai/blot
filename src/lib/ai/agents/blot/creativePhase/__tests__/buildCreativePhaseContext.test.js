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

  // Every caller passed product: null for a long time, because they all read a
  // plan_data key nothing writes. ctx.product went null with them, so the copy
  // prompt lost the product name and the image never got a price to print.
  // Resolving from the plan here is what keeps that from depending on 7 callers.
  it("resolves the product from the plan when the caller passes none", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase({ productDescription: "One chat, a whole ad account." }),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: {
        id: "p1",
        plan_data: {
          product_focus: {
            product_id: "prod-1",
            name: "blot sub",
            price_cents: 5900,
            margin_percent: 75,
            landing_url: "blot.dev",
          },
        },
      },
      product: null,
    });
    expect(ctx.product).toMatchObject({
      id: "prod-1",
      title: "blot sub",
      price_cents: 5900,
      margin_pct: 75,
      product_url: "blot.dev",
    });
    // The live products row still wins for the description, plan snapshots stale.
    expect(ctx.product.description).toBe("One chat, a whole ad account.");
    expect(ctx.gaps).not.toContain("no_product_description");
  });

  it("lets an explicit product argument win over the plan's", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: { id: "p1", plan_data: { product_focus: { product_id: "prod-1", name: "blot sub", price_cents: 5900 } } },
      product: { id: "prod-2", title: "other thing", price_cents: 1200 },
    });
    expect(ctx.product).toMatchObject({ id: "prod-2", title: "other thing", price_cents: 1200 });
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
    // rode the creative context. It must arrive curated: description + type + who it
    // is for + which ad owns it, without the economics (those live on the plan).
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
            new_customer_only: true,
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
      new_customer_only: true,
      // Absent on the plan = campaign-wide, which is the default for a real deal.
      applies_to_ad_index: null,
    });
  });

  // ⚠️ A FIELD DROPPED HERE IS A FIELD THE COPYWRITER NEVER SEES. The pin is the
  // whole mechanism keeping an offer-shaped ANGLE off the other ads, and curation
  // is the last place it can silently disappear.
  it("carries the offer's ad pin through, so a pinned deal stays on its one ad", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: {
        id: "p1",
        plan_data: {
          objective: "LEADS",
          offer: {
            type: "guarantee",
            description: "3-month challenge: if your ads don't earn back your fee, we refund it",
            applies_to_ad_index: 2,
          },
        },
      },
      product: null,
    });
    expect(ctx.plan.offer.applies_to_ad_index).toBe(2);
  });

  // Older plan rows were written when this file emitted the plural spelling, and
  // they still have to render the disclosure.
  it("reads the legacy plural spelling of new-customers-only", async () => {
    const ctx = await buildCreativePhaseContext({
      supabase: makeSupabase(),
      userId: "u1",
      brandKit: { brand_voice: [], brand_voice_examples: [], assets: [], scraped_pages: [] },
      plan: {
        id: "p1",
        plan_data: {
          objective: "SALES",
          offer: { type: "bundle", description: "2 for 1", new_customers_only: true },
        },
      },
      product: null,
    });
    expect(ctx.plan.offer.new_customer_only).toBe(true);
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
