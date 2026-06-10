/**
 * List a user's connected Meta ad accounts.
 *
 * One row per ad account lives in user_integrations (UNIQUE on
 * user_id + platform + ad_account_id). getMetaIntegration() resolves a single
 * account for API calls; this lists them all so chat can let the user pick
 * which account's campaigns to surface when more than one is connected.
 *
 * Pass the request-scoped supabase client + userId (both already on the tool
 * context) to avoid a second auth round-trip.
 *
 * @returns {Promise<{ accounts: Array<{id, name, currency, status}>, error: string|null }>}
 */
export async function listMetaAdAccounts(supabase, userId) {
  if (!supabase || !userId) {
    return { accounts: [], error: "Missing auth context." };
  }

  const { data: rows, error } = await supabase
    .from("user_integrations")
    .select("ad_account_id, metadata, connected_at")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .order("connected_at", { ascending: true });

  if (error) {
    console.error("[listMetaAdAccounts] query failed:", error.message);
    return { accounts: [], error: "Couldn't load your ad accounts." };
  }

  const accounts = (rows || []).map((r) => ({
    id: r.ad_account_id,
    name: r.metadata?.ad_account_name || r.ad_account_id,
    currency: r.metadata?.ad_account_currency || null,
    status: r.metadata?.ad_account_status ?? null,
  }));

  return { accounts, error: null };
}
