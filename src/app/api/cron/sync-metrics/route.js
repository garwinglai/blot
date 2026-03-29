/**
 * Daily data sync cron — Vercel cron calls this at 6am UTC.
 * Pipeline per user: fetch → transform → upsert → score → diagnose → lifecycle.
 * Each user is independent. Errors skip user, continue to next.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { processUserPipeline } from "@/services/analysis/processUser";

export async function GET(request) {
  // Verify cron secret
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const errors = [];
  let processed = 0;

  // Get all active Meta integrations
  const { data: integrations } = await adminClient
    .from("user_integrations")
    .select("id, user_id, access_token, token_expires_at, ad_account_id, metadata")
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null);

  for (const integration of integrations || []) {
    try {
      await processUserPipeline(adminClient, integration);
      processed++;
    } catch (err) {
      console.error(`[cron] Error processing user ${integration.user_id}:`, err.message);
      errors.push({ userId: integration.user_id, error: err.message });
    }
  }

  return NextResponse.json({ ok: true, processed, errors });
}
