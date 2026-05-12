/**
 * Audiences loader — reads `customer_lists` rows for the user. Each row
 * represents an uploaded customer list (Shopify pull or CSV upload) with
 * the Meta audience IDs derived from it (past customers, value-based seed,
 * lookalike).
 *
 * Used by the strategist to:
 *   - Inform archetype selection (LAL signal availability)
 *   - Drive customer_list_choice resolver default
 *   - Surface audience options on the review card
 *
 * Returns null when nothing is uploaded; never throws.
 */

/**
 * @typedef {Object} AudienceCtx
 * @property {string} id — customer_lists row id (UUID)
 * @property {string} name
 * @property {"shopify" | "csv"} source
 * @property {number | null} row_count
 * @property {string | null} past_customers_audience_id
 * @property {string | null} value_based_audience_id
 * @property {string | null} lookalike_audience_id
 * @property {string[] | null} lookalike_countries
 * @property {number | null} meta_match_count
 * @property {number | null} meta_delivery_status — Meta's delivery_status.code (200/300/400+)
 * @property {number | null} meta_operation_status — Meta's operation_status.code (200/441)
 * @property {boolean} meta_match_count_is_floor — true when count came back as Meta's 1000/1000 privacy floor
 * @property {string | null} meta_viability
 * @property {string} status
 */

const SELECT = [
  "id", "name", "source", "row_count",
  "past_customers_audience_id", "value_based_audience_id", "lookalike_audience_id",
  "lookalike_countries", "meta_match_count",
  "meta_delivery_status", "meta_operation_status", "meta_match_count_is_floor",
  "meta_viability", "status",
  "updated_at",
].join(", ");

/**
 * @param {{ supabase: any, userId: string }} args
 * @returns {Promise<AudienceCtx[] | null>}
 */
export async function loadAudiences({ supabase, userId }) {
  if (!supabase || !userId) return null;
  try {
    const { data, error } = await supabase
      .from("customer_lists")
      .select(SELECT)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    if (error) {
      console.warn("[strategist/loadAudiences] supabase error:", error.message);
      return null;
    }
    if (!data?.length) return null;
    return data.map((row) => ({
      id: row.id,
      name: row.name,
      source: row.source,
      row_count: row.row_count ?? null,
      past_customers_audience_id: row.past_customers_audience_id ?? null,
      value_based_audience_id: row.value_based_audience_id ?? null,
      lookalike_audience_id: row.lookalike_audience_id ?? null,
      lookalike_countries: row.lookalike_countries ?? null,
      meta_match_count: row.meta_match_count ?? null,
      meta_delivery_status: row.meta_delivery_status ?? null,
      meta_operation_status: row.meta_operation_status ?? null,
      meta_match_count_is_floor: row.meta_match_count_is_floor === true,
      meta_viability: row.meta_viability ?? null,
      status: row.status,
    }));
  } catch (err) {
    console.warn("[strategist/loadAudiences]", err.message);
    return null;
  }
}
