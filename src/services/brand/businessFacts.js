/**
 * The business_facts table: what Blot knows about a business, one short fact per row.
 *
 * ⚠️ A FACT THE OWNER REMOVED STAYS AS A TOMBSTONE (removed_at). The unique index on
 * (business, kind, text) includes removed rows, so the next read of the site cannot put it back.
 */
import { quoteWords } from "@/lib/ads/creative/quoteWords";
import { isFactLocked } from "@/lib/brand/lockedFields";

const COLUMNS = "id, product_id, kind, text, source, source_url, edited_by_owner, created_at";

/** Live facts for a business, and for one product when given (business-wide ones included). */
export async function loadBusinessFacts(supabase, { businessId, productId = null }) {
  if (!businessId) return [];
  let q = supabase.from("business_facts").select(COLUMNS).eq("business_id", businessId).is("removed_at", null);
  q = productId ? q.or(`product_id.is.null,product_id.eq.${productId}`) : q.is("product_id", null);
  const { data, error } = await q.order("created_at", { ascending: true }).limit(500);
  if (error) {
    console.warn("[businessFacts] load failed:", error.message);
    return [];
  }
  return data || [];
}

/**
 * The customer quotes on file, word for word: the only words an ad may set as a quote.
 * Read by the render, which sees no research block (test set round 10, 2026-10-01: a layout set a
 * reworded review in quote marks and credited it to "a founder on Blot").
 */
export async function loadCustomerQuotes(supabase, { userId }) {
  if (!userId) return [];
  const { data, error } = await supabase.from("business_facts").select("text").eq("user_id", userId)
    .eq("kind", "customer_words").is("removed_at", null).limit(30);
  if (error) {
    console.warn("[businessFacts] quotes load failed:", error.message);
    return [];
  }
  return (data || []).map((r) => quoteWords(r.text)).filter(Boolean);
}

/** Adds facts, skipping any the business already has or the owner removed. */
export async function addBusinessFacts(supabase, { userId, businessId, facts, source }) {
  const rows = (facts || []).map((f) => ({
    user_id: userId, business_id: businessId, product_id: f.product_id || null,
    kind: f.kind, text: f.text, source, source_url: f.source_url || null,
  }));
  if (!rows.length) return 0;
  // Removed rows are read too, so a fact the owner deleted is skipped rather than re-added.
  const { data: had } = await supabase.from("business_facts").select("kind, text").eq("business_id", businessId).limit(2000);
  const key = (r) => `${r.kind}\n${r.text.trim().toLowerCase()}`;
  const seen = new Set((had || []).map(key));
  const fresh = rows.filter((r) => !seen.has(key(r)) && seen.add(key(r)));
  if (!fresh.length) return 0;
  const { error } = await supabase.from("business_facts").insert(fresh);
  if (error) {
    console.warn("[businessFacts] insert failed:", error.message);
    return 0;
  }
  return fresh.length;
}

/**
 * A re-analyze replaces Business Context: every live fact the owner did not lock is deleted, and
 * the fresh read of the site fills the sections back in. Tombstones stay, so a fact the owner
 * removed still cannot come back. Deleted outright, not tombstoned, so a line the site still
 * says is read in again.
 */
export async function clearUnlockedFacts(supabase, { userId, locks }) {
  const { data, error } = await supabase.from("business_facts")
    .select("id, kind").eq("user_id", userId).is("removed_at", null).limit(2000);
  if (error) {
    console.warn("[businessFacts] clear read failed:", error.message);
    return 0;
  }
  const ids = (data || []).filter((f) => !isFactLocked(locks, f)).map((f) => f.id);
  if (!ids.length) return 0;
  const { error: delError } = await supabase.from("business_facts").delete().in("id", ids).eq("user_id", userId);
  if (delError) console.warn("[businessFacts] clear failed:", delError.message);
  return delError ? 0 : ids.length;
}

export async function setFactsStatus(supabase, businessId, status) {
  const { error } = await supabase.from("business_profiles")
    .update({ facts_status: status, facts_read_at: new Date().toISOString() }).eq("id", businessId);
  if (error) console.warn("[businessFacts] status write failed:", error.message);
}
