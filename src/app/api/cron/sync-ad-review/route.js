/**
 * Hourly cron — detects when a live campaign's ads clear Meta review (approved
 * and delivering) and notifies the user once. Meta has no "approved" webhook,
 * so this polls ad effective_status; rejections are still caught in real time by
 * /api/webhooks/meta. Notifications carry campaign_id, so clicking one opens the
 * campaign detail panel.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { syncAdReviewStatus, listUsersAwaitingReview } from "@/services/meta/campaigns/syncAdReview";
import { recordCronRun } from "@/services/cron/heartbeat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const adminClient = createAdminClient();

  // Gate first: if no campaign is awaiting review, exit before touching Meta.
  // A campaign drops out permanently once its approval notification exists, so
  // polling stops per campaign the moment it's detected as approved.
  const userIds = await listUsersAwaitingReview(adminClient);
  if (userIds.length === 0) {
    // Still a heartbeat: "nothing awaiting review" is a healthy outcome, and it has to
    // look different from the cron not running at all.
    await recordCronRun({ name: "sync-ad-review", startedAt, processed: 0, idle: true });
    return NextResponse.json({ ok: true, notified: 0, idle: true });
  }

  const { data: integrations } = await adminClient
    .from("user_integrations")
    .select("user_id, access_token, ad_account_id")
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .in("user_id", userIds);

  let notified = 0;
  const errors = [];
  for (const int of integrations || []) {
    try {
      const { approved } = await syncAdReviewStatus(
        adminClient, int.user_id, int.access_token, int.ad_account_id
      );
      notified += approved.length;
    } catch (err) {
      console.error(`[cron] sync-ad-review failed for user ${int.user_id}:`, err.message);
      errors.push(err.message);
    }
  }

  await recordCronRun({
    name: "sync-ad-review",
    startedAt,
    processed: (integrations || []).length,
    errors,
    details: { notified, awaiting_review_users: userIds.length },
  });
  return NextResponse.json({ ok: true, notified });
}
