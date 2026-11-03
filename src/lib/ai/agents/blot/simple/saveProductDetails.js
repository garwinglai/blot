/**
 * save_fact with action product — persist product economics the user states in chat to
 * the products row, so the deterministic math tools (compute_break_even,
 * propose_plan_document, budget with action assess) read real numbers instead
 * of the 0%/null placeholders a freshly-imported catalog ships with.
 *
 * The gap this closes: the LLM would gather a missing margin conversationally,
 * do the math correctly in-chat, then dead-end at plan-build because the
 * deterministic tools only trust the DB — which still said margin 0. Now Blot
 * writes the value (after confirming with the user — see the prompt rule) and
 * the plan builds cleanly.
 *
 * Unlike the strategist's extract_product_pricing, this takes product_id
 * directly (the LLM always has it from the @-mention / get_top_products /
 * read_business with action products) instead of guarding on working_draft.product_id_choice,
 * which the simple path only seeds at plan-propose time. Write + cache-bust
 * logic mirrors extract_product_pricing so behaviour stays consistent.
 */

import { tool } from "ai";
import { z } from "zod";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createSaveProductDetailsTool(ctx) {
  const { supabase, userId, conversationId } = ctx;

  return tool({
    description:
      "Persist product economics the USER stated in chat to their product " +
      "record. This WRITES the owner's data, so call it ONLY after the user has " +
      "explicitly agreed to save it — a separate 'yes', in a LATER message than " +
      "your ask. The user stating a number is NOT agreement to save it; never " +
      "call this in the same message you ask to save. Use when a product is " +
      "missing data the plan needs — most often margin (imports land at 0%) or " +
      "AOV — or when the user corrects an existing value. product_id MUST come from the " +
      "@-mention / read_business with action products / read_business with action products (a real catalog " +
      "id, never invented). Pass only the fields the user actually gave; omit " +
      "the rest. After this returns ok, re-run the economics and build — " +
      "do NOT tell the user to edit Shopify.",
    inputSchema: z
      .object({
        product_id: z.string().optional()
          .describe("The catalog product id the values apply to (from the @-mention / [ACTIVE PRODUCT] block / a catalog tool result). OMIT it to target the product already in focus this conversation — do NOT invent a placeholder like 'NEED_FROM_MENTIONS'. Never pass an asset id."),
        margin_pct: z.number().min(0).max(100).nullable().optional()
          .describe("Gross margin percent, 0-100. 'margin is 40%' or '$4 cost on a $35 item ≈ 89%' → 89. Pass null if not stated."),
        aov_cents: z.number().int().positive().nullable().optional()
          .describe("Average order value in CENTS — preserve the exact cents, do NOT round to a whole dollar. '$99.50' → 9950, '$120' → 12000. Captures real basket totals (bundles/cross-sell)."),
        customer_value_cents: z.number().int().positive().nullable().optional()
          .describe("What one customer is worth, in CENTS, for a subscription (lifetime value: what one customer pays over the whole subscription, e.g. $59 a month for 6 months → 35400) or a service (one job, or monthly fee × months for a retainer). Only a figure the user stated or confirmed; it replaces the one on the product."),
        close_rate_pct: z.number().positive().max(100).nullable().optional()
          .describe("For a subscription or a service: the percent of signups or leads that become paying customers, as the user stated it ('1 in 4' → 25). It replaces the one on the product."),
        price_cents: z.number().int().positive().nullable().optional()
          .describe("Unit selling price in CENTS. 'it sells for $34.95' → 3495."),
        cost_cents: z.number().int().min(0).nullable().optional()
          .describe("Unit cost of goods in CENTS. '$4 to make' → 400."),
        product_type: z.enum(["physical_product", "digital_product", "service", "subscription"]).nullable().optional()
          .describe("Canonical product type — one of these four exact values. Pass it ONLY when the USER has explicitly stated or confirmed the type; map THEIR answer to the canonical value (they say 'physical' → physical_product, 'a course' → digital_product, 'a service' → service, 'a monthly plan' → subscription). Do NOT infer it from the product name and save it on your own — ask the user first. Omit this field until they've answered."),
        product_url: z.string().nullable().optional()
          .describe("Landing page / product URL the user gives."),
      })
      .refine(
        (v) =>
          v.margin_pct != null || v.aov_cents != null || v.customer_value_cents != null || v.close_rate_pct != null || v.price_cents != null ||
          v.cost_cents != null || v.product_type != null || v.product_url != null,
        { message: "Pass at least one field the user stated — no-op saves are rejected." },
      ),
    execute: async ({ product_id, margin_pct, aov_cents, customer_value_cents, close_rate_pct, price_cents, cost_cents, product_type, product_url }) => {
      try {
        // Resolve the target id. The LLM often calls this on a turn where the
        // user didn't re-@-mention the product (e.g. "$99" answering an AOV
        // question) and either omits product_id or passes a placeholder. Fall
        // back to the product already in focus this conversation, mirroring the
        // self-heal in read_business with action products. (product_id is a loose string
        // in the schema so a placeholder can't fail validation before we get
        // here — we validate the shape ourselves.)
        const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const activeProductId = ctx.mentionScope?.activeProductId || null;
        const targetId = product_id && UUID_RE.test(product_id) ? product_id : activeProductId;
        if (!targetId) {
          return err("No product in scope to update. Ask the user to @-mention the product (or pick one) so the right record gets the change.");
        }

        // Ownership guard. RLS would block a foreign write anyway, but an
        // explicit check returns a cleaner error the LLM can act on.
        const { data: prodRow, error: prodErr } = await supabase
          .from("products")
          .select("id, title")
          .eq("id", targetId)
          .eq("user_id", userId)
          .maybeSingle();
        if (prodErr) return err(`product lookup failed: ${prodErr.message}`);
        if (!prodRow) {
          return err(`No product with id ${targetId} owned by you. This may be an asset id — use the product id from the @-mention or a catalog tool.`);
        }

        // Build the patch from only the stated fields. margin_percent and the
        // *_cents columns are all integers, but the LLM computes margin as a
        // decimal (e.g. "88.56%") and may hand back fractional cents — round
        // everything so a decimal never throws "invalid input syntax for type
        // integer" mid-save. aov gets the same user_manual provenance +
        // timestamp the pricing card stamps.
        const update = {};
        if (margin_pct != null) update.margin_percent = Math.round(margin_pct);
        if (aov_cents != null) {
          update.aov_cents = Math.round(aov_cents);
          update.aov_source = "user_manual";
          update.aov_last_computed_at = new Date().toISOString();
        }
        if (customer_value_cents != null) update.customer_value_cents = Math.round(customer_value_cents);
        if (close_rate_pct != null) update.close_rate_pct = close_rate_pct;
        if (price_cents != null) update.price_cents = Math.round(price_cents);
        if (cost_cents != null) update.cost_cents = Math.round(cost_cents);
        if (product_type != null) update.product_type = product_type;
        if (product_url != null) update.product_url = product_url;

        const { error: writeErr } = await supabase
          .from("products")
          .update(update)
          .eq("id", targetId)
          .eq("user_id", userId);
        if (writeErr) return err(`save failed: ${writeErr.message}`);

        // Bust the strategist product/cohort cache so the next tool call reads
        // the fresh row instead of a stale snapshot loaded earlier this turn.
        // Mirrors extract_product_pricing. Non-fatal on failure.
        if (conversationId) {
          try {
            const { data: conv } = await supabase
              .from("conversations")
              .select("metadata")
              .eq("id", conversationId)
              .eq("user_id", userId)
              .maybeSingle();
            const meta = conv?.metadata || {};
            const cache = { ...(meta.strategist_cache || {}) };
            let dirty = false;
            for (const s of ["products", `products_one_v2_${targetId}`, "cohort"]) {
              if (s in cache) { delete cache[s]; dirty = true; }
            }
            if (dirty) {
              await supabase
                .from("conversations")
                .update({ metadata: { ...meta, strategist_cache: cache } })
                .eq("id", conversationId)
                .eq("user_id", userId);
            }
          } catch (_) {
            /* stale for one cycle is fine */
          }
        }

        return ok({
          saved: true,
          product_id: targetId,
          product: prodRow.title,
          fields: Object.keys(update),
        });
      } catch (e) {
        return err(e.message || "Failed to save product details");
      }
    },
  });
}
