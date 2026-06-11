/**
 * Drill-down tools — Tier 3. Pull deeper data on demand. The agent calls
 * these only when a specific question requires the detail (e.g., recommending
 * retention → call get_past_winning_angles; need product cohort metrics →
 * get_product_cohort_metrics).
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
          // Column names must match the real products schema. The recency sort
          // uses last_sale_at (most recently selling SKUs first); revenue and
          // margin map to their real columns. nullsFirst:false keeps SKUs with
          // no sale/revenue data from crowding the top.
          const order = by === "revenue" ? "revenue_30d_cents" : by === "margin" ? "margin_percent" : "last_sale_at";
          const { data, error } = await ctx.supabase
            .from("products")
            .select("id, title, price_cents, margin_percent, status, description, units_sold_30d, revenue_30d_cents")
            .eq("user_id", ctx.userId)
            .eq("selected_for_import", true)
            .order(order, { ascending: false, nullsFirst: false })
            .limit(limit);
          // Surface a real query failure instead of masking it as an empty
          // catalog — a bad column or RLS error used to read as "no products."
          if (error) return err(`products query failed: ${error.message}`);
          if (!data?.length) return ok({ products: [], reason: "no_products_in_catalog" });
          return ok({
            products: data.map((p) => ({
              id: p.id,
              name: p.title,
              price_cents: p.price_cents,
              margin_pct: p.margin_percent,
              status: p.status,
              units_sold_30d: p.units_sold_30d,
              revenue_30d_cents: p.revenue_30d_cents,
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

  };
}
