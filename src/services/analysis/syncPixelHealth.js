/**
 * v5 Phase D: per-user weekly pixel-health snapshot writer.
 *
 * For one user: list active pixels via existing pixel.js helper, fetch one
 * snapshot per pixel, upsert one row per (user_id, pixel_id, snapshot_date)
 * into pixel_health_snapshots (Phase A migration enforces uniqueness — re-runs
 * on the same day overwrite via onConflict).
 *
 * Per-pixel failure logs and continues; one bad pixel must not skip the user.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §18, §19 | confidence: HIGH (locked schema).
 */

import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { fetchPixelHealthSnapshot } from "@/services/meta/pixelHealth";

function todayUtcDate() {
  return new Date().toISOString().split("T")[0];
}

export async function syncPixelHealth(adminClient, integration) {
  const { user_id: userId, access_token: accessToken, ad_account_id: adAccountId } = integration;
  if (!accessToken || !adAccountId) return { written: 0, errors: 0 };

  let pixels = [];
  try {
    pixels = await getPixelsForAdAccount(accessToken, adAccountId);
  } catch (err) {
    console.error(`[syncPixelHealth] list failed for ${userId}:`, err.message);
    return { written: 0, errors: 1 };
  }

  let written = 0;
  let errors = 0;
  const snapshotDate = todayUtcDate();

  for (const pixel of pixels) {
    const snap = await fetchPixelHealthSnapshot(accessToken, pixel.id, adAccountId);
    if (!snap) {
      errors++;
      continue;
    }

    const { error } = await adminClient
      .from("pixel_health_snapshots")
      .upsert(
        {
          user_id: userId,
          pixel_id: snap.pixel_id,
          snapshot_date: snapshotDate,
          emq_scores: snap.emq_scores,
          capi_coverage: snap.capi_coverage,
          last_fired_per_event: snap.last_fired_per_event,
          computed_at: snap.fetched_at,
        },
        { onConflict: "user_id,pixel_id,snapshot_date" }
      );

    if (error) {
      console.error(`[syncPixelHealth] upsert failed for ${pixel.id}:`, error.message);
      errors++;
    } else {
      written++;
    }
  }

  return { written, errors };
}
