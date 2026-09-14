/**
 * Save the product facts the owner typed in answer to what research found missing.
 *
 * Only for gaps that were actually asked, and only values verified against their words,
 * so this can't overwrite a margin nobody questioned. Saved before the next read, which
 * means the turn they answer is the turn the gap closes.
 */
export function productPatch({ gaps, verified, priceCents }) {
  const open = new Set((gaps || []).map((g) => g.id));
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

export async function saveProductFacts({ supabase, userId, productId, gaps, verified }) {
  if (!supabase || !userId || !productId) return { saved: [] };
  const { data: row } = await supabase.from("products").select("price_cents").eq("id", productId).eq("user_id", userId).maybeSingle();
  const patch = productPatch({ gaps, verified, priceCents: row?.price_cents });
  if (!Object.keys(patch).length) return { saved: [] };
  const { error } = await supabase.from("products").update(patch).eq("id", productId).eq("user_id", userId);
  if (error) {
    console.warn("[saveProductFacts] write failed (non-fatal):", error.message);
    return { saved: [] };
  }
  return { saved: Object.keys(patch) };
}
