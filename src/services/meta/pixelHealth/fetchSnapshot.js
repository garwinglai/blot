/**
 * v5 Phase D: per-pixel weekly snapshot fetcher.
 *
 * Pulls what Meta exposes today via available endpoints:
 *   - last_fired_time per event   → /{pixel_id}?fields=stats
 *   - per-event counts (30d/90d)  → existing getPixelEventStats helper
 *
 * EMQ + CAPI numerical scores require Meta's pixel diagnostic API which is
 * deferred to v1.1+ per BLOT-V5-ARCHITECTURE.md §17, §23. Until then those
 * keys are written as `null` so Phase F's `unmeasured` logic can detect the
 * missing signal without parsing fabricated heuristic values.
 *
 * Returns null on top-level failure — does not throw.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §18 | confidence: HIGH (locked schema).
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getPixelEventStats } from "@/services/meta/pixelStats";

export async function fetchPixelHealthSnapshot(accessToken, pixelId, adAccountId) {
  try {
    const client = createMetaClient(accessToken);
    const [pixelMeta, eventStats] = await Promise.all([
      fetchPixelStats(client, pixelId),
      getPixelEventStats(accessToken, adAccountId),
    ]);

    return {
      pixel_id: pixelId,
      last_fired_per_event: pixelMeta?.last_fired_per_event || {},
      // EMQ scores: deferred to v1.1+ per master §17, §23. Written as `null`
      // for every event so Phase F can reliably detect "unmeasured" state.
      // Source: BLOT-V5-ARCHITECTURE.md §23 | confidence: HIGH (deferral locked).
      emq_scores: nullEmqShape(eventStats),
      // CAPI coverage: deferred to v1.1+ for the same reason.
      // Source: BLOT-V5-ARCHITECTURE.md §23 | confidence: HIGH (deferral locked).
      capi_coverage: nullCapiShape(eventStats),
      fetched_at: new Date().toISOString(),
    };
  } catch (err) {
    console.error("[fetchPixelHealthSnapshot]", err.message);
    return null;
  }
}

async function fetchPixelStats(client, pixelId) {
  try {
    const res = await client.request(`/${pixelId}`, {
      params: { fields: "last_fired_time" },
    });
    return { last_fired_per_event: res?.last_fired_time ? { _global: res.last_fired_time } : {} };
  } catch (err) {
    console.warn(`[fetchPixelStats] ${pixelId}:`, err.message);
    return null;
  }
}

function nullEmqShape(eventStats) {
  if (!eventStats?.events?.length) return {};
  return Object.fromEntries(eventStats.events.map((e) => [e.eventType, null]));
}

function nullCapiShape(eventStats) {
  if (!eventStats?.events?.length) return {};
  return Object.fromEntries(eventStats.events.map((e) => [e.eventType, null]));
}
