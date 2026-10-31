/**
 * read_business with action products — read-only tool for CONVERSE mode.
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
      "Get the user's product catalog. ALWAYS prefer product_id when available — " +
      "@-mentions carry exact product IDs and any [MENTIONS] context block lists " +
      "them by id. Fall back to product_name (substring match) only when no id " +
      "is available. Returns full details for a single product or a name list " +
      "for disambiguation when multiple products exist.",
    inputSchema: z.object({
      product_id: z.string().optional()
        .describe("Exact product id from an @-mention or the [MENTIONS] block. ALWAYS use this when the user @-mentioned a product — it's an exact id lookup, no fuzzy match. One id per tool call."),
      product_name: z.string().optional()
        .describe("Fallback: substring match on title. Use ONLY when no product_id is available (e.g., user typed the name in prose without @-mentioning)."),
      compare_all: z.boolean().default(false)
        .describe("Set true ONLY for comparison/ranking questions like 'which product should I advertise?' Returns full catalog."),
      include_sales_data: z.boolean().default(true)
        .describe("Include units_sold_30d and revenue_30d."),
    }),
    execute: async ({ product_id, product_name, compare_all, include_sales_data }) => {
      try {
        console.info("[blot:diag] read_business with action products: invoked", {
          product_id: product_id || null,
          product_name: product_name || null,
          compare_all: !!compare_all,
          path: product_id ? "by_id" : product_name ? "by_name" : "list_all",
        });
        // A non-UUID product_id is the model passing a title, slug, or placeholder
        // (e.g. "Ellie Pad", "mentioning Ellie Pad", "product_id") instead of a real
        // id — common when there's no [MENTIONS] block to copy from. Don't error and
        // leak that to the user: SELF-HEAL. Prefer an explicit product_name, else the
        // conversation's active product, else treat the string as a name search. This
        // also guards Postgres from throwing 'invalid input syntax for type uuid'.
        if (product_id) {
          const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (!UUID_RE.test(product_id)) {
            const activeId = context.mentionScope?.activeProductId || null;
            if (!product_name && activeId) {
              product_id = activeId;
            } else {
              if (!product_name) product_name = product_id;
              product_id = null;
            }
            console.info("[blot:diag] read_business with action products: self-healed non-uuid product_id", {
              fell_back_to: product_id ? "active_product" : "product_name",
            });
          }
        }

        // aov_cents is the per-product Average Order Value (what the basket
        // typically totals when THIS product converts — captures bundle /
        // cross-sell). Without it in the select, the LLM saw only price_cents
        // and was passing price as AOV to budget with action assess — which
        // produced break-even math computed off price instead of basket
        // value. Include it on both code paths so any downstream tool the
        // LLM chains into has the real AOV.
        const columns = include_sales_data
          ? "id, title, product_type, price_cents, aov_cents, margin_percent, product_url, units_sold_30d, revenue_30d_cents, last_sale_at"
          : "id, title, product_type, price_cents, aov_cents, margin_percent, product_url";

        // Count first (head:true returns count without rows) so we can tell
        // the LLM "showing N of M" when results are truncated. Without this,
        // the LLM treats truncated results as the whole catalog and tells
        // the user things like "you have 5 snowboards" when there are more.
        let countQuery = supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("selected_for_import", true);
        if (product_id) {
          countQuery = countQuery.eq("id", product_id);
        } else if (product_name) {
          countQuery = countQuery.ilike("title", `%${product_name}%`);
        }
        const { count: totalMatching } = await countQuery;

        let query = supabase
          .from("products")
          .select(columns)
          .eq("user_id", userId)
          .eq("selected_for_import", true)
          .order("revenue_30d_cents", { ascending: false, nullsFirst: false });

        // product_id wins over product_name. Exact id match is unambiguous; if
        // the agent had a real id and we still ran the ilike, we'd risk
        // matching the wrong row when titles share substrings (the "Snowboard"
        // collision bug from dogfood).
        if (product_id) {
          query = query.eq("id", product_id);
        } else if (product_name) {
          query = query.ilike("title", `%${product_name}%`);
        }

        let { data: rows, error } = await query.limit(product_id ? 1 : product_name ? 5 : 50);

        if (error) return JSON.stringify({ error: error.message });

        // Self-heal: a valid-UUID product_id that matches no product is almost
        // always an ASSET id the model grabbed from the [MENTIONS] block (assets
        // and products are both UUIDs, so the syntax guard above doesn't catch
        // it), or a stale id from a prior turn. When the conversation has an
        // anchored active product, resolve to it instead of erroring — the
        // user's intent is the product in focus. This keeps "build it" working
        // when the product wasn't re-@-mentioned this turn.
        let resolvedViaActive = false;
        const activeProductId = context.mentionScope?.activeProductId || null;
        if ((!rows || rows.length === 0) && product_id && activeProductId && activeProductId !== product_id) {
          const { data: activeRows } = await supabase
            .from("products")
            .select(columns)
            .eq("user_id", userId)
            .eq("selected_for_import", true)
            .eq("id", activeProductId)
            .limit(1);
          if (activeRows?.length) {
            rows = activeRows;
            resolvedViaActive = true;
            console.info("[blot:diag] read_business with action products: self-healed bad product_id → active product", {
              passed_id: product_id,
              active_product_id: activeProductId,
            });
          }
        }

        if (!rows?.length) {
          return JSON.stringify({
            error: product_id
              ? `No product with id "${product_id}". This may be an asset id, not a product id — product ids come from the [MENTIONS] block's product_id lines or the [ACTIVE PRODUCT] block. Retry with the correct product_id, or with product_name="<title>".`
              : product_name
                ? `No product matching "${product_name}". Ask the user to clarify.`
                : "No products found. Import products from Shopify or add them manually.",
          });
        }

        // Image presence — products store photos in the ASSETS table (joined by
        // product_id), never on the product row. The creatives step can't build
        // an ad without one, so report has_image per product; the planner asks
        // for it (via the product panel) when it's missing. Presence-only query —
        // no signed URLs needed, so it's cheap even on compare_all.
        const rowIds = rows.map((r) => r.id).filter(Boolean);
        const withImage = new Set();
        if (rowIds.length) {
          const { data: imgAssets } = await supabase
            .from("assets")
            .select("product_id")
            .eq("user_id", userId)
            .in("product_id", rowIds);
          for (const a of imgAssets || []) if (a.product_id) withImage.add(a.product_id);
        }

        // Format money fields as display strings so the LLM never has to do
        // cents-to-dollars math itself. The recurring "$263 for a $2629.95
        // product" bug came from the LLM mis-dividing price_cents — quoting
        // the formatted string instead removes the failure mode entirely.
        const formatDollars = (cents) =>
          typeof cents === "number"
            ? `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : null;
        const enrichedRows = rows.map((r) => ({
          ...r,
          has_image: withImage.has(r.id),
          ...(typeof r.price_cents === "number" && { price_display: formatDollars(r.price_cents) }),
          ...(typeof r.aov_cents === "number" && r.aov_cents > 0 && { aov_display: formatDollars(r.aov_cents) }),
          ...(typeof r.revenue_30d_cents === "number" && { revenue_30d_display: formatDollars(r.revenue_30d_cents) }),
          ...(typeof r.margin_percent === "number" && { margin_display: `${r.margin_percent}%` }),
        }));

        // Single product or filtered → return full details
        if (product_id || product_name || rows.length === 1 || compare_all) {
          const truncated = typeof totalMatching === "number" && totalMatching > rows.length;
          return JSON.stringify({
            products: enrichedRows,
            count: rows.length,
            ...(resolvedViaActive && {
              resolved_via_active_product: true,
              note: `The id you passed didn't match a product (it may have been an asset id), so this resolved to the active product in focus, "${enrichedRows[0]?.title}". Use product_id "${enrichedRows[0]?.id}" going forward.`,
            }),
            ...(typeof totalMatching === "number" && { total_matching: totalMatching }),
            ...(truncated && {
              truncated: true,
              truncation_note: `Showing ${rows.length} of ${totalMatching} matches. There are ${totalMatching - rows.length} more — narrow the query if needed.`,
            }),
            has_margins: rows.some((r) => r.margin_percent > 0),
            has_sales: rows.some((r) => r.units_sold_30d > 0),
            // Single focal product with no photo on file → the planner asks for
            // one FIRST, via the product panel deep link (see PLANNING block).
            ...(enrichedRows.length === 1 && !enrichedRows[0].has_image && { needs_product_image: true }),
          });
        }

        // Multiple products, no filter → disambiguation
        return JSON.stringify({
          disambiguation: true,
          message: `The user has ${typeof totalMatching === "number" ? totalMatching : rows.length} products. Ask which one they want to focus on.`,
          product_names: rows.map((r) => r.title),
          ...(typeof totalMatching === "number" && { total_matching: totalMatching }),
        });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Failed to load products" });
      }
    },
  });
}
