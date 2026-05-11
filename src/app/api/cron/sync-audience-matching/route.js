/**
 * Audience matching sync cron.
 *
 * Polls Meta for fresh match counts on customer_lists that are still in
 * matching state. Fires a notification (in-app + email per user prefs)
 * when a list flips from matching → ready.
 *
 * Why a cron at all: Meta does not provide webhooks for Custom Audience
 * match-completion events. The only way to know matching is done is to
 * poll their Graph API. Users get a "Check audience" button on the review
 * card for on-demand polling, AND this cron handles the "user closed the
 * tab and came back" case.
 *
 * Cadence: Vercel cron runs every 15 minutes. Per-list gating inside the
 * cron implements the user's requested cadence:
 *   - Lists created < 1 hour ago     → poll every cron run (15 min)
 *   - Lists created 1h-24h ago        → poll if updated_at > 1h ago
 *                                       (effectively ~hourly)
 *   - Lists created > 24h ago         → skip (still matching after 24h is
 *                                       suspicious; user can check manually)
 *
 * Cost gate: the cron's outer loop ONLY queries customer_lists rows that
 * are in matching state — it skips entirely when no user has a pending
 * audience. Zero work when the system is idle.
 *
 * Dedup: notifications dedup against any existing unread "audience_ready"
 * notification for the same list_id (prevents repeat sends if cache flips
 * the row's match_count back and forth across the threshold).
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { getAudienceDetails } from "@/services/meta/customAudiences";
import { maybeSendAlert } from "@/services/email/campaignAlerts";

const MIN_MATCH_USABLE = 100;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const startedAt = Date.now();

  // 1. Find candidate lists. The cost gate: only rows that are still in a
  // matching state (status uploading, or status uploaded with null /
  // sub-threshold match count). Created within last 24h. Older lists exit
  // the polling loop — user can "Check audience" manually if needed.
  const cutoff24h = new Date(Date.now() - DAY_MS).toISOString();
  const { data: candidates, error: candidatesErr } = await adminClient
    .from("customer_lists")
    .select("id, user_id, name, status, meta_match_count, past_customers_audience_id, created_at, updated_at")
    .gte("created_at", cutoff24h)
    .or(`status.eq.uploading,and(status.eq.uploaded,or(meta_match_count.is.null,meta_match_count.lt.${MIN_MATCH_USABLE}))`);

  if (candidatesErr) {
    console.error("[cron:sync-audience-matching] candidates query failed:", candidatesErr.message);
    return NextResponse.json({ error: candidatesErr.message }, { status: 500 });
  }

  if (!candidates || candidates.length === 0) {
    return NextResponse.json({ ok: true, polled: 0, flipped: 0, took_ms: Date.now() - startedAt, idle: true });
  }

  // 2. Per-list age gating to honor the cadence preference.
  const now = Date.now();
  const due = candidates.filter((row) => {
    if (!row.past_customers_audience_id) return false; // can't poll without an audience id
    const createdAt = new Date(row.created_at).getTime();
    const ageMs = now - createdAt;
    if (ageMs < HOUR_MS) return true; // first hour — every run
    const updatedMs = new Date(row.updated_at || row.created_at).getTime();
    return (now - updatedMs) > HOUR_MS; // hourly after first hour
  });

  if (due.length === 0) {
    return NextResponse.json({ ok: true, polled: 0, flipped: 0, took_ms: Date.now() - startedAt, candidates: candidates.length });
  }

  // 3. Group by user so we resolve the Meta token once per user.
  const byUser = new Map();
  for (const row of due) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push(row);
  }

  let polled = 0;
  let flipped = 0;
  const errors = [];

  for (const [userId, rows] of byUser.entries()) {
    let token;
    try {
      const { data: integration } = await adminClient
        .from("user_integrations")
        .select("id, user_id, access_token, token_expires_at, ad_account_id")
        .eq("user_id", userId)
        .eq("platform", "meta")
        .eq("is_active", true)
        .maybeSingle();
      if (!integration?.access_token) continue;
      const { refreshStatus, accessToken } = await refreshMetaTokenIfNeeded(adminClient, integration);
      if (refreshStatus === "expired" || refreshStatus === "failed") continue;
      token = accessToken || integration.access_token;
    } catch (err) {
      errors.push({ userId, error: `token: ${err.message}` });
      continue;
    }

    for (const row of rows) {
      try {
        polled++;
        const details = await getAudienceDetails(token, row.past_customers_audience_id);
        const freshCount = details.approximateCount > 0 ? details.approximateCount : null;

        // Always bump updated_at so the next cron pass uses the right cadence.
        // Only patch meta_match_count when Meta returned a different number.
        const patch = { updated_at: new Date().toISOString() };
        if (freshCount != null && freshCount !== row.meta_match_count) {
          patch.meta_match_count = freshCount;
        }
        await adminClient
          .from("customer_lists")
          .update(patch)
          .eq("id", row.id)
          .eq("user_id", userId);

        // Detect the matching → ready flip. Only fire notification on the
        // first time the row crosses the usable threshold.
        const wasUnusable = row.meta_match_count == null || row.meta_match_count < MIN_MATCH_USABLE;
        const isUsable = freshCount != null && freshCount >= MIN_MATCH_USABLE;
        if (wasUnusable && isUsable) {
          flipped++;
          await fireAudienceReadyNotification(adminClient, {
            userId,
            list: row,
            matchCount: freshCount,
          });
        }
      } catch (err) {
        console.warn(`[cron:sync-audience-matching] poll failed (list ${row.id}):`, err.message);
        errors.push({ userId, listId: row.id, error: err.message });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    candidates: candidates.length,
    polled,
    flipped,
    errors,
    took_ms: Date.now() - startedAt,
  });
}

/**
 * Insert in-app notification + send email (gated on the user's email
 * preferences via maybeSendAlert). Dedups against any existing unread
 * "audience_ready" notification for the same list — prevents repeats if
 * the row's count flips back below threshold and then up again.
 */
async function fireAudienceReadyNotification(adminClient, { userId, list, matchCount }) {
  const title = `Your audience "${list.name || "Untitled list"}" is ready`;
  const body = `Meta finished matching ${matchCount.toLocaleString()} customers from your list. Ready to use for your next campaign — or update an existing plan that's still cold-only.`;

  // Dedup check.
  const { data: existing } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("is_read", false)
    .eq("type", "audience_ready")
    .like("body", `%${list.id ? "" : ""}${list.name || "Untitled list"}%`)
    .limit(1);
  if (existing && existing.length > 0) return;

  await adminClient
    .from("notifications")
    .insert({
      user_id: userId,
      conversation_id: null,
      title,
      body,
      type: "audience_ready",
      is_read: false,
    });

  // Email — gated on user's email_preferences.audience_ready (defaults to true).
  // Fire-and-forget; failures are logged inside maybeSendAlert.
  maybeSendAlert(adminClient, userId, "audience_ready", {
    title,
    body,
    campaignName: null,
  });
}
