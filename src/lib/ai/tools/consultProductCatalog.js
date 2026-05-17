/**
 * consult_product_catalog — read-only tool for CONVERSE mode.
 * Fetches user's product catalog with prices, margins, and sales data.
 * Enforces product disambiguation: returns names only when multiple
 * products exist and no specific product or compare_all is requested.
 */

import { tool } from "ai";
import { z } from "zod";

export function createConsultProductCatalogTool(context) {
  const { supabase, userId } = context;

  return tool({
    description:
      "Get the user's product catalog. Returns full details for a single product, " +
      "or a name list for disambiguation when multiple products exist.",
    inputSchema: z.object({
      product_name: z.string().optional()
        .describe("Filter to a specific product by name. Pass when the user specified a product."),
      compare_all: z.boolean().default(false)
        .describe("Set true ONLY for comparison/ranking questions like 'which product should I advertise?' Returns full catalog."),
      include_sales_data: z.boolean().default(true)
        .describe("Include units_sold_30d and revenue_30d."),
    }),
    execute: async ({ product_name, compare_all, include_sales_data }) => {
      try {
        const columns = include_sales_data
          ? "title, product_type, price_cents, margin_percent, product_url, units_sold_30d, revenue_30d_cents, last_sale_at"
          : "title, product_type, price_cents, margin_percent, product_url";

        let query = supabase
          .from("products")
          .select(columns)
          .eq("user_id", userId)
          .eq("selected_for_import", true)
          .order("revenue_30d_cents", { ascending: false, nullsFirst: false });

        if (product_name) {
          query = query.ilike("title", `%${product_name}%`);
        }

        const { data: rows, error } = await query.limit(product_name ? 5 : 50);

        if (error) return JSON.stringify({ error: error.message });
        if (!rows?.length) {
          return JSON.stringify({
            error: product_name
              ? `No product matching "${product_name}". Ask the user to clarify.`
              : "No products found. Import products from Shopify or add them manually.",
          });
        }

        // Single product or filtered → return full details
        if (product_name || rows.length === 1 || compare_all) {
          return JSON.stringify({
            products: rows,
            count: rows.length,
            has_margins: rows.some((r) => r.margin_percent > 0),
            has_sales: rows.some((r) => r.units_sold_30d > 0),
          });
        }

        // Multiple products, no filter → disambiguation
        return JSON.stringify({
          disambiguation: true,
          message: `The user has ${rows.length} products. Ask which one they want to focus on.`,
          product_names: rows.map((r) => r.title),
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Failed to load products" });
      }
    },
  });
}
