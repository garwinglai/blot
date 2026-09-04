/**
 * business_economics table helpers.
 *
 * Unit economics (AOV, margin, break-even/target CPA, LTV, etc.) live in a
 * dedicated 1:1 table separate from business_profiles. business_profiles
 * stays the home for identity, location, and analytics-cache fields.
 */

// `aov_breakdown` is added by a separate migration the user applies manually.
// We include it in the select but the helpers below tolerate it being missing
// from the row (treated as `{}`) in case the migration hasn't run yet on a
// given environment. Same goes for the upsert path: Supabase will surface a
// PostgREST error if the column doesn't exist; we catch that and retry without
// the field so production reads/writes don't break before the migration runs.
const ECONOMICS_COLUMNS = [
  "id",
  "business_id",
  "user_id",
  "aov_cents",
  "aov_cents_override",
  "aov_source",
  "aov_sample_size",
  "aov_window_days",
  "aov_last_synced_at",
  "aov_breakdown",
  "monthly_revenue_cents",
  "monthly_order_count",
  "revenue_currency",
  "revenue_fetched_at",
  "profit_margin_percent",
  "contribution_margin_percent",
  "margin_source",
  "break_even_cpa_cents",
  "break_even_roas",
  "target_cpa_cents",
  "target_roas",
  "shipping_cost_cents",
  "payment_processing_fee_pct",
  "return_rate_pct",
  "ltv_cents",
  "repeat_purchase_rate_pct",
  "created_at",
  "updated_at",
].join(", ");

const ECONOMICS_COLUMNS_LEGACY = ECONOMICS_COLUMNS.split(", ")
  .filter((c) => c !== "aov_breakdown")
  .join(", ");

/**
 * The currency the STORE prices in — product price, AOV, revenue. Distinct from
 * the Meta ad account's billing currency (see getAdCurrency in
 * @/lib/utils/getMetaIntegration); the two can legitimately differ.
 *
 * Order: what Shopify told us the shop bills in, then the product's own code,
 * then the ad account as a last inference, then USD.
 *
 * @param {object|null} economics - A business_economics row.
 * @param {object|null} product - A products row.
 * @param {string|null} adCurrency - Fallback from the connected ad account.
 * @returns {string} ISO 4217 code.
 */
export function getStoreCurrency(economics, product = null, adCurrency = null) {
  return economics?.revenue_currency || product?.currency || adCurrency || "USD";
}

/** PostgREST signals an unknown column with code 42703 or PGRST204 / message. */
function isUnknownColumnError(err) {
  if (!err) return false;
  if (err.code === "42703" || err.code === "PGRST204") return true;
  const msg = (err.message || "").toLowerCase();
  return msg.includes("aov_breakdown") && (msg.includes("does not exist") || msg.includes("column"));
}

/**
 * Fetch the economics row for a user. Returns null if no row exists.
 *
 * Falls back to the legacy column list if `aov_breakdown` doesn't exist on
 * the deployed schema yet — keeps reads working before the migration runs.
 */
export async function getBusinessEconomics(supabase, userId) {
  let { data, error } = await supabase
    .from("business_economics")
    .select(ECONOMICS_COLUMNS)
    .eq("user_id", userId)
    .maybeSingle();
  if (error && isUnknownColumnError(error)) {
    ({ data, error } = await supabase
      .from("business_economics")
      .select(ECONOMICS_COLUMNS_LEGACY)
      .eq("user_id", userId)
      .maybeSingle());
  }
  if (error && error.code !== "PGRST116") throw error;
  if (data && data.aov_breakdown == null) data.aov_breakdown = {};
  return data || null;
}

/**
 * Fetch or create the economics row for a (user, business) pair.
 * Used at every read site so a missing row never blocks downstream code.
 *
 * Insert .select() uses the legacy column list — it always works regardless
 * of whether the `aov_breakdown` migration has run, and a freshly inserted
 * row has no breakdown to read anyway. Post-migration the column defaults
 * to `{}` (matches what we initialize here for the JS object).
 */
export async function getOrCreateBusinessEconomics(supabase, userId, businessId) {
  const existing = await getBusinessEconomics(supabase, userId);
  if (existing) return existing;
  const { data, error } = await supabase
    .from("business_economics")
    .insert({ user_id: userId, business_id: businessId })
    .select(ECONOMICS_COLUMNS_LEGACY)
    .single();
  if (error) throw error;
  if (data && data.aov_breakdown == null) data.aov_breakdown = {};
  return data;
}

/**
 * Upsert economics fields. Creates the row on first call, updates after.
 * Pass only the columns being changed; the helper fills in user_id + business_id.
 *
 * If `aov_breakdown` is missing from the deployed schema we strip it from the
 * payload + select and retry — so callers can always pass the breakdown
 * without checking whether the migration has run.
 */
export async function upsertBusinessEconomics(supabase, userId, businessId, fields) {
  const existing = await getBusinessEconomics(supabase, userId);

  const tryWrite = async (payload, columns) => {
    if (existing) {
      return supabase
        .from("business_economics")
        .update(payload)
        .eq("user_id", userId)
        .select(columns)
        .single();
    }
    return supabase
      .from("business_economics")
      .insert({ user_id: userId, business_id: businessId, ...payload })
      .select(columns)
      .single();
  };

  let { data, error } = await tryWrite(fields, ECONOMICS_COLUMNS);
  if (error && isUnknownColumnError(error)) {
    const { aov_breakdown: _drop, ...legacyFields } = fields;
    void _drop;
    ({ data, error } = await tryWrite(legacyFields, ECONOMICS_COLUMNS_LEGACY));
  }
  if (error) throw error;
  if (data && data.aov_breakdown == null) data.aov_breakdown = {};
  return data;
}
