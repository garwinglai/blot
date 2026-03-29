/**
 * Analytics snapshot persistence — throttled time-series writes.
 * Saves traffic/revenue snapshots for trend analysis by Blot's AI.
 *
 * Data flow:
 *   API Route (live fetch) ──▶ saveSnapshot() ──▶ analytics_snapshots table
 *                                    │
 *                                    └── throttle: skip if snapshot exists within 6h
 */

const THROTTLE_HOURS = 6;

/**
 * Save an analytics snapshot if no recent one exists.
 * @param {object} supabase - Supabase client
 * @param {string} userId - User ID
 * @param {'traffic'|'revenue'} type - Snapshot type
 * @param {object} data - Snapshot data (JSONB)
 */
export async function saveSnapshot(supabase, userId, type, data) {
  if (!data || typeof data !== "object") return;

  const since = new Date(Date.now() - THROTTLE_HOURS * 60 * 60 * 1000).toISOString();
  const { data: recent } = await supabase
    .from("analytics_snapshots")
    .select("id")
    .eq("user_id", userId)
    .eq("snapshot_type", type)
    .gte("captured_at", since)
    .limit(1)
    .maybeSingle();

  if (recent) return;

  await supabase.from("analytics_snapshots").insert({
    user_id: userId,
    snapshot_type: type,
    data,
  });
}
