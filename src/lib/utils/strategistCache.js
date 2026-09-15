/**
 * Strategist cache invalidation helpers.
 *
 * The strategist loads `context_snapshot` once per chat turn through
 * `loadStrategistContext`, with section-level TTLs cached on
 * `conversations.metadata.strategist_cache`. When the user edits a row that
 * a loader reads (campaign_defaults, products, brand kit, audiences, etc.)
 * via a panel or settings endpoint, the next strategist turn would serve
 * stale data until the natural TTL expires (1h-24h depending on section).
 *
 * These helpers drop named sections from the cache so the next turn re-fetches
 * fresh data. User-scoped variant busts every conversation the user owns;
 * conversation-scoped variant busts a single conversation.
 *
 * Failure-soft: cache bust errors are logged and swallowed — a stale cache
 * is bad UX but it self-heals at the natural TTL, so we never want a panel
 * save to fail because of a downstream cache write.
 */

/**
 * Drop the named sections from `metadata.strategist_cache` on every
 * conversation owned by the user that has a strategist_cache set.
 *
 * Use after panel / settings writes that affect user-wide context loaders.
 *
 * A section name also drops its per-account keys ("meta_account" drops
 * "meta_account:act_123"), which is how loadContext stores Meta sections.
 */
export async function bustStrategistCacheForUser(supabase, userId, sections) {
  if (!supabase || !userId) return;
  if (!Array.isArray(sections) || sections.length === 0) return;
  try {
    const { data: convs } = await supabase
      .from("conversations")
      .select("id, metadata")
      .eq("user_id", userId)
      .not("metadata->strategist_cache", "is", null);
    if (!convs?.length) return;
    for (const c of convs) {
      const cache = { ...((c.metadata && c.metadata.strategist_cache) || {}) };
      let dirty = false;
      for (const key of Object.keys(cache)) {
        if (sections.some((s) => key === s || key.startsWith(`${s}:`))) {
          delete cache[key];
          dirty = true;
        }
      }
      if (!dirty) continue;
      await supabase
        .from("conversations")
        .update({ metadata: { ...c.metadata, strategist_cache: cache } })
        .eq("id", c.id)
        .eq("user_id", userId);
    }
  } catch (e) {
    console.warn("[strategistCache] bustForUser failed:", e.message);
  }
}
