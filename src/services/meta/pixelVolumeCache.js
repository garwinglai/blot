/**
 * The 28-day pixel event counts the strategist plans against, cached on the
 * integration row.
 *
 * ⚠️ THIS FIELD WAS READ IN FOUR PLACES AND WRITTEN IN ZERO.
 *
 * `metadata.pixel_event_volumes_28d` fed the optimization-event ladder
 * (derivePixelOptimizationOptions), the budget recommendation's lifetime event
 * count, the plan's purchase-volume input, and the strategist's decision
 * context. Nothing ever put a value there — confirmed against every live
 * integration row, all of them missing the key — so all four read null and
 * quietly took their "no data" branch. That is the worst shape a gap can have:
 * the ladder does not error on null, it reports "No pixel events fired in last
 * 28 days. Pixel may be misconfigured or site has low traffic", which is a
 * confident, specific, wrong sentence about a pixel that may be firing fine.
 *
 * Read-through cache rather than a cron: the one moment the number is needed is
 * when a plan is being built, and that is also the one moment we are guaranteed
 * to hold a valid token for the account. A cron would need its own token
 * refresh path to keep a value nobody may ask for.
 *
 * Never throws. A failed fetch returns whatever was cached (possibly null), and
 * null must keep meaning "unknown" to every caller — never "nothing fired".
 */

import { getPixelEventBreakdown } from "./pixelStats";

/**
 * How long a cached count stays good.
 *
 * It is a 28-day rolling window, so a few hours of drift moves it by a fraction
 * of a percent — while re-reading costs a paged walk over ~670 hourly buckets on
 * the critical path of a plan build. Six hours keeps a same-day planning session
 * on one fetch.
 */
export const PIXEL_VOLUME_TTL_MS = 6 * 60 * 60 * 1000;

/** True when the cached counts cannot be trusted for this pixel right now. */
export function isStale(metadata, pixelId, now = Date.now()) {
  if (!metadata?.pixel_event_volumes_28d) return true;
  const meta = metadata.pixel_event_volumes_meta;
  // Counts cached for a DIFFERENT pixel are not stale, they are wrong — a user
  // switching pixels would otherwise plan against the old pixel's history.
  if (!meta || meta.pixel_id !== pixelId) return true;
  const at = Date.parse(meta.fetched_at || "");
  if (Number.isNaN(at)) return true;
  return now - at > PIXEL_VOLUME_TTL_MS;
}

/**
 * The 28-day counts for `pixelId`, refreshing the cache when stale.
 *
 * @returns {Promise<Object|null>} { CANONICALEVENTNAME: count }, or null when
 *   never fetched and this attempt failed. Callers MUST read null as unknown.
 */
export async function getPixelVolumes({ supabase, integrationId, accessToken, pixelId, metadata }) {
  const cached = metadata?.pixel_event_volumes_28d || null;
  if (!pixelId || !accessToken || !supabase || !integrationId) return cached;
  if (!isStale(metadata, pixelId)) return cached;

  try {
    const volumes = await getPixelEventBreakdown(accessToken, pixelId);
    // null is a failed or unsupported call, NOT an empty pixel. Writing it would
    // cache "unknown" as if it were an answer and re-arm the exact wrong
    // sentence this module exists to stop.
    if (!volumes) return cached;

    /**
     * ⚠️ RE-READ BEFORE WRITING. `metadata` is a SNAPSHOT the caller took, and by
     * the time a plan build or an analysis gets here it can be many minutes old —
     * a whole chat turn, in the worst case. Writing a whole jsonb column from a
     * stale copy silently deletes every key someone else added in between, and
     * the key most likely to be added in between is `pixel_event_map`: the owner
     * answers the mapping card, then the very next planning turn refreshes these
     * counts and erases the answer. It comes back as "unmapped" with no error
     * anywhere, which reads as the owner never having filled it in.
     *
     * The window is still not zero (Supabase cannot express a jsonb merge through
     * .update()), but it goes from minutes to milliseconds.
     */
    const { data: fresh } = await supabase
      .from("user_integrations")
      .select("metadata")
      .eq("id", integrationId)
      .maybeSingle();

    const { error } = await supabase
      .from("user_integrations")
      .update({
        metadata: {
          ...(fresh?.metadata || metadata || {}),
          pixel_event_volumes_28d: volumes,
          pixel_event_volumes_meta: { pixel_id: pixelId, fetched_at: new Date().toISOString() },
        },
      })
      .eq("id", integrationId);
    if (error) console.warn("[pixelVolumeCache] write failed:", error.message);

    return volumes;
  } catch (err) {
    console.warn("[pixelVolumeCache] refresh failed:", err.message);
    return cached;
  }
}
