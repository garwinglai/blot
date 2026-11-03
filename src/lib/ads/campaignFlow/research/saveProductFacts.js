/**
 * Save the facts the owner typed in answer to what research found missing.
 *
 * Only for gaps that were actually asked, and only values verified against their words,
 * so this can't overwrite a margin nobody questioned. Saved before the next read, which
 * means the turn they answer is the turn the gap closes.
 */
import { VALUE_TYPES } from "@/lib/ads/business/resolveRevenuePerOrder";

const openGaps = (gaps) => new Set((gaps || []).map((g) => g.id));

export function productPatch({ gaps, verified, priceCents }) {
  const open = openGaps(gaps);
  const v = verified || {};
  const patch = {};
  if (open.has("margin")) {
    if (v.margin_pct) patch.margin_percent = Math.round(v.margin_pct);
    else if (v.unit_cost_cents && priceCents > v.unit_cost_cents) {
      patch.margin_percent = Math.round(((priceCents - v.unit_cost_cents) / priceCents) * 100);
    }
    if (v.unit_cost_cents) patch.cost_cents = v.unit_cost_cents;
  }
  if (open.has("product_type") && v.product_type) patch.product_type = v.product_type;
  return patch;
}

/**
 * What one customer is worth, saved on the product (owner call 2026-11-03): what they said one is
 * worth, or for a subscription the months they stay times the price (the row holds one month).
 *
 * ⚠️ WHENEVER THEY SAY IT, NOT ONLY WHILE IT WAS MISSING. It was written to the account only while
 * the lifetime gap was open, so once a value existed a correction ("they stay 6 months") was dropped.
 * Less than one payment is a misread, not a lifetime. Only for a subscription or a service.
 */
export function valuePatch({ verified, priceCents, productType }) {
  const v = verified || {};
  const type = v.product_type || productType;
  if (!VALUE_TYPES.has(type)) return {};
  const fromMonths = type === "subscription" && v.subscriber_months && priceCents > 0 ? Math.round(priceCents * v.subscriber_months) : null;
  const value = [v.lifetime_value_cents, fromMonths].find((c) => c > 0 && !(priceCents > c));
  return value ? { customer_value_cents: value } : {};
}

/**
 * The share of leads or signups that pay, saved on the product (owner call 2026-11-03) so setup, the
 * analysis and the daily check read one number and nobody asks twice. Whenever they say it (verified
 * against their words by verifyIntake, newest answer first), for a subscription or a service.
 */
export function closeRatePatch({ verified, productType }) {
  const v = verified || {};
  const type = v.product_type || productType;
  const rate = v.close_rate_pct;
  return VALUE_TYPES.has(type) && rate > 0 && rate <= 100 ? { close_rate_pct: rate } : {};
}

async function writeProduct({ supabase, userId, productId, patch }) {
  if (!Object.keys(patch).length) return [];
  const { error } = await supabase.from("products").update(patch).eq("id", productId).eq("user_id", userId);
  if (!error) return Object.keys(patch);
  console.warn("[saveProductFacts] product write failed (non-fatal):", error.message);
  return [];
}

export async function saveProductFacts({ supabase, userId, productId, gaps, verified }) {
  if (!supabase || !userId || !productId) return { saved: [] };
  const { data: row } = await supabase.from("products").select("price_cents, product_type").eq("id", productId).eq("user_id", userId).maybeSingle();
  const facts = { gaps, verified, priceCents: row?.price_cents, productType: row?.product_type };
  const saved = await writeProduct({ supabase, userId, productId, patch: { ...productPatch(facts), ...valuePatch(facts), ...closeRatePatch(facts) } });
  return { saved };
}
