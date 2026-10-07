/**
 * Hourly cron, two jobs:
 *  1. Ad review: detects when a live campaign's ads clear Meta review and notifies the
 *     user once. Meta has no "approved" webhook, so this polls ad effective_status.
 *  2. Spend watch: critical problems on every live campaign (rejected ads, stopped or
 *     over spending, budget or spending limit reached, account can't deliver), emailed
 *     once. No AI and no credits. See services/alerts/spendWatch.
 * Notifications carry campaign_id, so clicking one opens the campaign detail panel.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { syncAdReviewStatus, listUsersAwaitingReview } from "@/services/meta/campaigns/syncAdReview";
import { recordCronRun } from "@/services/cron/heartbeat";
import { runSpendWatch } from "@/services/alerts/spendWatch/runSpendWatch";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const adminClient = createAdminClient();

  // The two jobs fail apart: a broken review sync must never cost an owner a spend alert.
  const [review, watch] = await Promise.all([
    syncReviews(adminClient).catch((err) => ({ notified: 0, processed: 0, errors: [err.message] })),
    runSpendWatch(adminClient).catch((err) => ({ owners: 0, sent: 0, cleared: 0, errors: [err.message] })),
  ]);

  await recordCronRun({
    name: "sync-ad-review",
    startedAt,
    processed: review.processed + watch.owners,
    // "Nothing awaiting review and nothing live" is healthy, and has to look different
    // from the cron not running at all.
    idle: review.processed === 0 && watch.owners === 0,
    errors: [...review.errors, ...watch.errors],
    details: {
      notified: review.notified,
      awaiting_review_users: review.awaiting ?? 0,
      spend_watch: { owners: watch.owners, accounts: watch.accounts ?? 0, alerts_sent: watch.sent, cleared: watch.cleared },
    },
  });
  return NextResponse.json({ ok: true, notified: review.notified, alerts_sent: watch.sent });
}

async function syncReviews(adminClient) {
  // Gate first: if no campaign is awaiting review, exit before touching Meta.
  // A campaign drops out permanently once its approval notification exists, so
  // polling stops per campaign the moment it's detected as approved.
  const userIds = await listUsersAwaitingReview(adminClient);
  if (userIds.length === 0) return { notified: 0, processed: 0, awaiting: 0, errors: [] };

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
  return { notified, processed: (integrations || []).length, awaiting: userIds.length, errors };
}
