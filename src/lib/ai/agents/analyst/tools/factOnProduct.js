/**
 * An answer given in a campaign analysis, saved onto the campaign's product too (owner call
 * 2026-11-03), so setup, the analysis and the daily check read one number and the product panel
 * shows it. The ledger row keeps its own copy, for the record and so nobody asks twice.
 */
import { VALUE_TYPES } from "@/lib/ads/business/resolveRevenuePerOrder";

/**
 * The product fields an answered fact sets. Pure.
 * lead_close_rate arrives as a ratio (normalizeFactValue); the product holds a percent.
 * retained_periods is billing periods a customer stays: the price times that, never under one payment.
 */
export function productPatchForFact({ key, value, product }) {
  if (!VALUE_TYPES.has(product?.product_type)) return {};
  if (key === "lead_close_rate" && value > 0 && value <= 1) return { close_rate_pct: Math.round(value * 1000) / 10 };
  if (key === "retained_periods" && value >= 1 && product.price_cents > 0) {
    return { customer_value_cents: Math.round(product.price_cents * value) };
  }
  return {};
}

/** Best-effort: the ledger write already succeeded, so a failure here never fails the record. */
export async function saveFactOnProduct({ supabase, userId, metaCampaignId, key, value }) {
  if (!metaCampaignId || !["lead_close_rate", "retained_periods"].includes(key)) return [];
  try {
    const { data: campaign } = await supabase.from("campaigns").select("product_id")
      .eq("user_id", userId).eq("meta_campaign_id", metaCampaignId).maybeSingle();
    if (!campaign?.product_id) return [];
    const { data: product } = await supabase.from("products").select("product_type, price_cents")
      .eq("user_id", userId).eq("id", campaign.product_id).maybeSingle();
    const patch = productPatchForFact({ key, value, product });
    if (!Object.keys(patch).length) return [];
    const { error } = await supabase.from("products").update(patch).eq("user_id", userId).eq("id", campaign.product_id);
    return error ? [] : Object.keys(patch);
  } catch (err) {
    console.warn("[saveFactOnProduct] non-fatal:", err?.message);
    return [];
  }
}
