/**
 * v5 Phase D: weekly pixel-health snapshot cron.
 * Runs Mondays 05:00 UTC (per vercel.json) — 1h before the daily sync-metrics
 * cron so any pixel-token issue surfaces in this smaller cron first.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §18, §19 | confidence: HIGH (locked schema).
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { syncPixelHealth } from "@/services/analysis/syncPixelHealth";
import { recordCronRun } from "@/services/cron/heartbeat";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const adminClient = createAdminClient();
  const errors = [];
  let processed = 0;
  let totalWritten = 0;

  const { data: integrations } = await adminClient
    .from("user_integrations")
    .select("id, user_id, access_token, token_expires_at, ad_account_id")
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null);

  for (const integration of integrations || []) {
    try {
      const { refreshStatus } = await refreshMetaTokenIfNeeded(adminClient, integration);
      if (refreshStatus === "expired" || refreshStatus === "failed") {
        console.warn(`[sync-pixel-health] Token ${refreshStatus} for ${integration.user_id}`);
        continue;
      }
      const { written, errors: pixelErrors } = await syncPixelHealth(adminClient, integration);
      totalWritten += written;
      processed++;
      if (pixelErrors > 0) {
        errors.push({ userId: integration.user_id, pixelErrors });
      }
    } catch (err) {
      console.error(`[sync-pixel-health] user ${integration.user_id}:`, err.message);
      errors.push({ userId: integration.user_id, error: err.message });
    }
  }

  await recordCronRun({
    name: "sync-pixel-health",
    startedAt,
    processed,
    idle: !(integrations || []).length,
    errors,
    details: { snapshots_written: totalWritten },
  });
  return NextResponse.json({ ok: true, processed, totalWritten, errors });
}
