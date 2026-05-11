/**
 * Drill-down tools — Tier 3. Pull deeper data on demand. The agent calls
 * these only when a specific question requires the detail (e.g., picking a
 * hook angle → call get_review_themes; recommending retention → call
 * get_past_winning_angles).
 *
 * Some tools are stubbed for v0 with explicit `not_configured` responses
 * where the underlying data source isn't wired yet (reviews, traffic). This
 * lets the agent reason about the absence rather than failing.
 */

import { tool } from "ai";
import { z } from "zod";
import { applyProductLearnings } from "@/lib/ads/business/applyProductLearnings";
import { resolveCohortMetrics } from "@/lib/ads/business/resolveCohortMetrics";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createDrilldownTools(ctx) {
  return {
    get_top_products: tool({
      description: "Top products from the user's catalog with names, prices, " +
        "margins, inventory status. Use to anchor a campaign on a specific SKU.",
      inputSchema: z.object({
        by: z.enum(["recency", "revenue", "margin"]).default("recency"),
        limit: z.number().int().min(1).max(20).default(5),
      }),
      execute: async ({ by, limit }) => {
        try {
          const order = by === "revenue" ? "price_cents" : by === "margin" ? "margin_pct" : "updated_at";
          const { data } = await ctx.supabase
            .from("products")
            .select("id, title, price_cents, margin_pct, image_url, inventory_quantity, status, description")
            .eq("user_id", ctx.userId)
            .order(order, { ascending: false })
            .limit(limit);
          if (!data?.length) return ok({ products: [], reason: "no_products_in_catalog" });
          return ok({
            products: data.map((p) => ({
              id: p.id,
              name: p.title,
              price_cents: p.price_cents,
              margin_pct: p.margin_pct,
              image_url: p.image_url,
              inventory_status: p.inventory_quantity == null
                ? "unknown"
                : (p.inventory_quantity > 0 ? "in_stock" : "out_of_stock"),
              description_excerpt: (p.description || "").slice(0, 240),
            })),
          });
        } catch (e) { return err(e.message); }
      },
    }),

    get_past_winning_angles: tool({
      description: "Winning hook angles from past campaigns for a given product. " +
        "Confidence-weighted by Meta learning status (SUCCESS=1.0, LEARNING=0.5, " +
        "LEARNING_LIMITED=0.25). Excludes decisive losers. Returns null when no " +
        "completed campaigns exist for this product.",
      inputSchema: z.object({
        product_id: z.string().uuid().optional(),
        objective: z.string().default("SALES"),
        projected_cpa_cents: z.number().int().positive().optional(),
      }),
      execute: async ({ product_id, objective, projected_cpa_cents }) => {
        try {
          let q = ctx.supabase
            .from("product_learnings")
            .select("*")
            .eq("user_id", ctx.userId)
            .in("blot_assessment", ["complete", "complete_early_stop"])
            .order("created_at", { ascending: false })
            .limit(10);
          if (product_id) q = q.eq("product_id", product_id);
          const { data: rows } = await q;
          if (!rows?.length) return ok({ learnings: null, reason: "no_completed_campaigns" });
          const learned = applyProductLearnings({
            pastLearnings: rows,
            projectedCpaCents: projected_cpa_cents || null,
            objective,
          });
          return ok({ learnings: learned, sample_size: rows.length });
        } catch (e) { return err(e.message); }
      },
    }),

    get_review_themes: tool({
      description: "Voice-of-customer themes extracted from product reviews. " +
        "Returns top positive themes, top negative themes, and verbatim quotes. " +
        "Lazy-extracted via Haiku 4.5 on first call; cached weekly per product. " +
        "Use to source hook angles when past Meta data is thin. Returns " +
        "not_configured when the user hasn't connected a review source yet.",
      inputSchema: z.object({
        product_id: z.string().uuid().optional(),
      }),
      execute: async ({ product_id }) => {
        // v0 stub: review source not wired. When integrated (Shopify reviews,
        // Judge.me, Yotpo, etc.), populate here. Cache key: (user_id, product_id),
        // refreshed weekly. Themes pass via Haiku 4.5 — see plan §1.
        try {
          // TODO(v0.5): wire review provider integration. Until then, agent
          // should fall back to product descriptions + past angles.
          return ok({
            themes: null,
            reason: "review_source_not_configured",
            hint: "No review provider connected. Reason hooks from product descriptions + past learnings + industry priors instead.",
          });
        } catch (e) { return err(e.message); }
      },
    }),

    read_past_ad: tool({
      description: "Read a past Meta ad's actual copy, image description, and " +
        "performance metrics. Use to ground hook recommendations in what " +
        "actually worked. media_type=video returns copy + tag only until " +
        "vision support ships in v1.",
      inputSchema: z.object({
        ad_id: z.string(),
      }),
      execute: async ({ ad_id }) => {
        // v0 stub: structural shape ready, fetch logic not wired. The Meta
        // ads service exposes ad-level reads; image vision pass needs caching
        // (~$0.01/ad). Wire in v0.5 alongside review themes.
        return ok({
          ad_id,
          copy: null,
          media_type: "image",
          visual_analysis: {
            description: null,
            transcript: null,
            key_frames_described: [],
            supported: false,
          },
          performance: null,
          blot_tag: null,
          reason: "past_ad_read_not_configured",
          hint: "Vision pass + Meta ads fetch wiring deferred to v0.5. Use blot_tag from past_learnings when available.",
        });
      },
    }),

    get_product_cohort_metrics: tool({
      description: "Per-product cohort metrics from Shopify orders: cohort size " +
        "(how many orders contain this product), repeat-buyer rate, average LTV " +
        "for buyers of this product. The richest unit-economics signal we have " +
        "— use this BEFORE falling back to brand-level or industry priors. " +
        "Returns reason='no_shopify' or reason='no_orders_for_product' when " +
        "the data isn't available; agent should surface request_panel " +
        "accordingly (Shopify panel for the first, accept the absence for the " +
        "second).",
      inputSchema: z.object({
        product_id: z.string().min(1),
      }),
      execute: async ({ product_id }) => {
        try {
          const { data: integration } = await ctx.supabase
            .from("user_integrations")
            .select("access_token, metadata")
            .eq("user_id", ctx.userId)
            .eq("platform", "shopify")
            .eq("is_active", true)
            .maybeSingle();
          if (!integration?.access_token || !integration?.metadata?.shop_domain) {
            return ok({ cohort: null, reason: "no_shopify" });
          }
          const cohort = await resolveCohortMetrics({
            productId: product_id,
            shopDomain: integration.metadata.shop_domain,
            shopifyAccessToken: integration.access_token,
            userId: ctx.userId,
          });
          if (!cohort || cohort.size === 0) {
            return ok({ cohort: null, reason: "no_orders_for_product" });
          }
          return ok({
            cohort: {
              size: cohort.size,
              repeat_rate: cohort.repeat_rate,
              avg_ltv_cents: cohort.avg_ltv_cents,
            },
            confidence: cohort.size >= 50 ? "high" : (cohort.size >= 10 ? "med" : "low"),
            hint: "Use cohort.avg_ltv_cents as the richest revenue-per-acquisition signal. Fall back to brand-level Economics or product price only when cohort is null or low-confidence.",
          });
        } catch (e) { return err(e.message); }
      },
    }),

    get_traffic_funnel: tool({
      description: "Site traffic + funnel breakdown: monthly sessions, channel " +
        "mix, site CVR by source, mobile share, top landing pages. Use to detect " +
        "whether the bottleneck is ads vs site CVR. Returns not_configured when " +
        "Google Analytics isn't connected.",
      inputSchema: z.object({}),
      execute: async () => {
        // v0 stub: GA integration exists per memory but funnel summarizer
        // isn't wired into strategist context yet.
        return ok({
          traffic: null,
          reason: "ga_funnel_not_configured",
          hint: "Site funnel data not wired yet. If site CVR matters, ask the user directly or surface the GA panel.",
        });
      },
    }),
  };
}
