/**
 * Save the facts the owner typed in answer to what research found missing.
 *
 * Only for gaps that were actually asked, and only values verified against their words,
 * so this can't overwrite a margin nobody questioned. Saved before the next read, which
 * means the turn they answer is the turn the gap closes.
 */
import { upsertBusinessEconomics } from "@/lib/db/businessEconomics";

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
 * A subscriber's lifetime value: what they said one is worth, or the months they stay times
 * the price, which a subscription's product row holds as one month. Also taken the turn they
 * first say it's a subscription, so the answer they gave alongside isn't asked for again.
 * Less than one payment is a misread, not a lifetime.
 */
export function economicsPatch({ gaps, verified, priceCents }) {
  const open = openGaps(gaps);
  const v = verified || {};
  if (!open.has("customer_lifetime") && !(open.has("product_type") && v.product_type === "subscription")) return {};
  const fromMonths = v.subscriber_months && priceCents > 0 ? Math.round(priceCents * v.subscriber_months) : null;
  const ltv = [v.lifetime_value_cents, fromMonths].find((c) => c > 0 && !(priceCents > c));
  return ltv ? { ltv_cents: ltv } : {};
}

async function writeProduct({ supabase, userId, productId, patch }) {
  if (!Object.keys(patch).length) return [];
  const { error } = await supabase.from("products").update(patch).eq("id", productId).eq("user_id", userId);
  if (!error) return Object.keys(patch);
  console.warn("[saveProductFacts] product write failed (non-fatal):", error.message);
  return [];
}

async function writeEconomics({ supabase, userId, patch }) {
  if (!Object.keys(patch).length) return [];
  try {
    const { data: profile } = await supabase.from("business_profiles").select("id").eq("user_id", userId)
      .order("last_scraped_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
    await upsertBusinessEconomics(supabase, userId, profile?.id, patch);
    return Object.keys(patch);
  } catch (err) {
    console.warn("[saveProductFacts] economics write failed (non-fatal):", err?.message || err);
    return [];
  }
}

export async function saveProductFacts({ supabase, userId, productId, gaps, verified }) {
  if (!supabase || !userId || !productId) return { saved: [] };
  const { data: row } = await supabase.from("products").select("price_cents").eq("id", productId).eq("user_id", userId).maybeSingle();
  const facts = { gaps, verified, priceCents: row?.price_cents };
  const saved = await Promise.all([
    writeProduct({ supabase, userId, productId, patch: productPatch(facts) }),
    writeEconomics({ supabase, userId, patch: economicsPatch(facts) }),
  ]);
  return { saved: saved.flat() };
}
