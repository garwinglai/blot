/**
 * v5 Phase F — weekly folklore validation cron.
 *
 * Runs Mondays 08:00 UTC (per vercel.json) — 1h after sync-pixel-health
 * and 2h after sync-metrics so the data-ingestion path settles before
 * the validator reads it.
 *
 * NOTE: master spec called for `0 6 * * 1` but sync-metrics already owns
 * `0 6 * * *` (daily). Slot is `0 8 * * 1` instead to avoid collision —
 * documented as a Phase F deviation from the spec.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §21 | confidence: HIGH.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { validateFolkloreForUser } from "@/services/analysis/v5/folkloreValidator";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const errors = [];
  let processedUsers = 0;
  let totalWritten = 0;

  // Reach all users that have v5 plans — keyed off campaign_plans rather
  // than user_integrations so unconnected accounts (no Meta token) still
  // get past-firing analysis if they had previous v5 activity.
  const { data: users } = await adminClient
    .from("campaign_plans")
    .select("user_id")
    .not("user_id", "is", null);
  const uniqueUserIds = [...new Set((users || []).map((u) => u.user_id))];

  for (const userId of uniqueUserIds) {
    try {
      const { written } = await validateFolkloreForUser(adminClient, userId);
      totalWritten += written;
      processedUsers++;
    } catch (err) {
      console.error(`[sync-folklore-validation] user ${userId}:`, err.message);
      errors.push({ userId, error: err.message });
    }
  }

  return NextResponse.json({
    ok: true, processedUsers, totalWritten, errors,
  });
}
