/**
 * Snapshot an entity's own most-recent daily metrics for the decision ledger.
 *
 * When Blot scales an ad set or kills an ad, the "before" it later measures the
 * outcome against must be THAT entity's numbers — not the whole campaign's.
 * campaign_metrics_daily now holds campaign / adset / ad grain, so this reads the
 * exact grain the action targets. Returns {} when the entity has no synced row yet
 * (fresh entity the cron hasn't reached), so callers can store an empty baseline
 * without special-casing.
 */

const SNAPSHOT_FIELDS =
  "date, spend_cents, impressions, clicks, conversions, conversion_value_cents, roas, ctr, cpc_cents, frequency";

export async function snapshotEntityMetrics(supabase, userId, entityType, entityId) {
  if (!supabase || !userId || !entityType || !entityId) return {};
  // Account-grain actions (spend cap) have no per-entity daily rows — skip the dead query.
  if (entityType === "account") return {};
  const { data } = await supabase
    .from("campaign_metrics_daily")
    .select(SNAPSHOT_FIELDS)
    .eq("user_id", userId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data || {};
}
