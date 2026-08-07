/**
 * Daily data sync cron — Vercel cron calls this at 6am UTC.
 * Pipeline per user: fetch → transform → upsert → score → diagnose → lifecycle.
 * Each user is independent. Errors skip user, continue to next.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { processUserPipeline } from "@/services/analysis/processUser";
import { alertOps, isDegradedRun } from "@/services/analysis/monitor/monitorReliability";
import { recordCronRun, pruneCronHeartbeats } from "@/services/cron/heartbeat";

export async function GET(request) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const adminClient = createAdminClient();
  const errors = [];
  let processed = 0;

  // Get all active Meta integrations
  const { data: integrations, error: fetchErr } = await adminClient
    .from("user_integrations")
    .select("id, user_id, access_token, token_expires_at, ad_account_id, metadata")
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null);

  // Couldn't even enumerate the work — a total sync failure. Page the team rather
  // than returning ok with processed:0 (a silent stall everything downstream trusts).
  if (fetchErr) {
    console.error("[cron] sync-metrics could not load integrations:", fetchErr.message);
    await alertOps(`sync-metrics FAILED to enumerate integrations: ${fetchErr.message}`);
    await recordCronRun({ name: "sync-metrics", startedAt, ok: false, errors: [fetchErr.message] });
    return NextResponse.json({ ok: false, error: fetchErr.message }, { status: 500 });
  }

  const cronStart = Date.now();

  for (const integration of integrations || []) {
    try {
      await processUserPipeline(adminClient, integration);
      processed++;
    } catch (err) {
      console.error(`[cron] Error processing user ${integration.user_id}:`, err.message);
      errors.push({ userId: integration.user_id, error: err.message });
    }
  }

  // Record capacity metrics
  const totalDurationMs = Date.now() - cronStart;
  const totalUsers = (integrations || []).length;
  let metrics = null;

  if (totalUsers > 0) {
    const avgPerUserMs = Math.round(totalDurationMs / totalUsers);
    const estimatedMaxUsers = avgPerUserMs > 0 ? Math.floor(300000 / avgPerUserMs) : 0;
    const atCapacityPct = Math.floor((totalDurationMs / 300000) * 100);

    metrics = { totalDurationMs, avgPerUserMs, estimatedMaxUsers, atCapacityPct };

    await adminClient.from("cron_metrics").insert({
      run_date: new Date().toISOString().split("T")[0],
      users_processed: totalUsers,
      total_duration_ms: totalDurationMs,
      avg_per_user_ms: avgPerUserMs,
      estimated_max_users: estimatedMaxUsers,
      at_capacity_pct: atCapacityPct,
    });

    if (atCapacityPct > 70) {
      console.warn(`[cron] CAPACITY WARNING: ${atCapacityPct}% of 300s limit used (${totalDurationMs}ms for ${totalUsers} users)`);
      await alertOps(`sync-metrics at ${atCapacityPct}% of the 300s limit (${totalUsers} users) — approaching the ceiling`, { context: metrics });
    }
  }

  // A large share of users failing is systemic (token rot wave, Meta outage,
  // broken deploy) — page the team instead of logging into the void. The
  // account-wide stale-data backstop in the monitor sweep catches a TOTAL stall;
  // this catches a bad-but-partial run.
  if (isDegradedRun({ processed: totalUsers, errorCount: errors.length })) {
    await alertOps(`sync-metrics degraded: ${errors.length} of ${totalUsers} users errored`, { context: { errors: errors.slice(0, 10) } });
  }

  // Heartbeat + the one daily prune. This cron owns pruning because it runs once a day
  // and has the most headroom (7% of its limit today), so the high-frequency crons stay
  // a single insert each.
  await recordCronRun({
    name: "sync-metrics",
    startedAt,
    processed,
    idle: totalUsers === 0,
    errors,
    details: { integrations: totalUsers, at_capacity_pct: metrics?.atCapacityPct ?? null },
  });
  await pruneCronHeartbeats(adminClient);

  return NextResponse.json({ ok: true, processed, errors, metrics });
}
