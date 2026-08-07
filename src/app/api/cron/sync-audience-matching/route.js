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
 * Dedup: notifications.metadata.list_id is the dedup key. Prevents repeat
 * sends if a row's count flips back below threshold and then up again, AND
 * survives audience-name collisions (which the previous LIKE-on-body
 * approach silently broke).
 *
 * Reliability: a 4-min execution budget keeps us inside Vercel's 5-min
 * function timeout even under heavy load. If we hit the budget, we exit
 * cleanly — the next cron run picks up where we left off (rows are sorted
 * oldest-updated-first for fairness). Meta rate-limit error codes break
 * the user loop early so we don't burn budget on doomed calls.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { getAudienceDetails } from "@/services/meta/customAudiences";
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { recordCronRun } from "@/services/cron/heartbeat";

// Meta's operation_status.code values we care about.
// 441 = "still finding people who fit your audience criteria" (matching in progress).
// 200 = normal/done. Anything else means matching is no longer in progress.
const OP_STATUS_MATCHING = 441;
const OP_STATUS_DONE = 200;

// Meta's delivery_status.code values we care about.
// 200 = audience is active and ready to deliver.
// 300 = audience smaller than it should be — not usable for delivery.
const DELIVERY_STATUS_READY = 200;
const DELIVERY_STATUS_TOO_SMALL = 300;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
// Stay safely inside Vercel's 5-min cap. If we don't finish, the next run
// continues — rows are sorted oldest-updated-first so the most-stale lists
// get attention first.
const DEADLINE_MS = 4 * 60 * 1000;
// Meta error codes that mean "back off" — see Graph API docs on rate limiting.
const META_RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const startedAt = Date.now();
  const cutoff24h = new Date(Date.now() - DAY_MS).toISOString();

  // 1. Find candidate lists. Two separate queries because PostgREST's
  // 3-level nested logical operators (or → and → or) is at the parser's
  // edge and silently misbehaves in some supabase-js versions. Each branch
  // here is single-level, parses unambiguously, and merges client-side.
  //
  // Continuation criterion is now operation_status (Meta's authoritative
  // "still matching?" flag), not match_count. The old match_count gate
  // misclassified privacy-floored audiences: real match could be 50, capped
  // to row_count, look "ready" — even when delivery_status was 300.
  // operation_status === 441 means matching in progress; any other value
  // (or 200 specifically) means Meta is done, regardless of how big the
  // result ended up.
  const SELECT_FIELDS =
    "id, user_id, name, status, meta_match_count, meta_delivery_status, meta_operation_status, meta_match_count_is_floor, row_count, past_customers_audience_id, created_at, updated_at";
  const [uploadingRes, uploadedRes] = await Promise.all([
    adminClient
      .from("customer_lists")
      .select(SELECT_FIELDS)
      .eq("status", "uploading")
      .gte("created_at", cutoff24h),
    adminClient
      .from("customer_lists")
      .select(SELECT_FIELDS)
      .eq("status", "uploaded")
      .or(`meta_operation_status.is.null,meta_operation_status.eq.${OP_STATUS_MATCHING}`)
      .gte("created_at", cutoff24h),
  ]);

  if (uploadingRes.error || uploadedRes.error) {
    const err = uploadingRes.error || uploadedRes.error;
    console.error("[cron:sync-audience-matching] candidates query failed:", err.message);
    await recordCronRun({ name: "sync-audience-matching", startedAt, ok: false, errors: [err.message] });
    return NextResponse.json({ error: err.message }, { status: 500 });
  }

  const candidates = [...(uploadingRes.data || []), ...(uploadedRes.data || [])];
  if (candidates.length === 0) {
    await recordCronRun({ name: "sync-audience-matching", startedAt, processed: 0, idle: true });
    return NextResponse.json({ ok: true, polled: 0, flipped: 0, took_ms: Date.now() - startedAt, idle: true });
  }

  // 2. Per-list age gating to honor the cadence preference. Then sort
  // oldest-updated first so the most-stale rows are polled before any
  // deadline cutoff — a row updated 6h ago is more interesting than one
  // updated 5min ago.
  const now = Date.now();
  const due = candidates
    .filter((row) => {
      if (!row.past_customers_audience_id) return false;
      const createdAt = new Date(row.created_at).getTime();
      const ageMs = now - createdAt;
      if (ageMs < HOUR_MS) return true; // first hour — every run
      const updatedMs = new Date(row.updated_at || row.created_at).getTime();
      return (now - updatedMs) > HOUR_MS; // hourly after first hour
    })
    .sort((a, b) => {
      const aMs = new Date(a.updated_at || a.created_at).getTime();
      const bMs = new Date(b.updated_at || b.created_at).getTime();
      return aMs - bMs; // ascending — oldest first
    });

  if (due.length === 0) {
    // Candidates exist but none are due under the cadence gate — still a healthy run.
    await recordCronRun({ name: "sync-audience-matching", startedAt, processed: 0, idle: true, details: { candidates: candidates.length } });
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
  let truncated = false;
  const errors = [];

  outer: for (const [userId, rows] of byUser.entries()) {
    if (Date.now() - startedAt > DEADLINE_MS) {
      truncated = true;
      break;
    }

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
      const { refreshStatus, integration: updated } = await refreshMetaTokenIfNeeded(adminClient, integration);
      if (refreshStatus === "expired" || refreshStatus === "failed") continue;
      token = updated.access_token || integration.access_token;
    } catch (err) {
      errors.push({ userId, error: `token: ${err.message}` });
      continue;
    }

    let rateLimitedThisUser = false;
    for (const row of rows) {
      if (Date.now() - startedAt > DEADLINE_MS) {
        truncated = true;
        break outer;
      }
      try {
        const details = await getAudienceDetails(token, row.past_customers_audience_id);
        polled++;

        // When Meta returns the privacy floor (1000/1000 for audiences below
        // the disclosure threshold), the real match could be anywhere from 0
        // to 999. Store match_count as null in that case — the is_floor flag
        // carries the truth ("matched, exact hidden"). Old approach stored
        // the 1000 sentinel (or row_count cap) and downstream code couldn't
        // tell truth from floor.
        const raw = details.approximateCount;
        const isFloor = details.approximateCountIsPrivacyFloor === true;
        let freshCount;
        if (raw == null || raw < 0) {
          freshCount = null; // matching not done yet — Meta returns -1
        } else if (isFloor) {
          freshCount = null; // floored, exact hidden; is_floor carries the signal
        } else {
          freshCount = raw;
        }

        // delivery_status / operation_status are Meta's authoritative
        // process-control signals. Persist them — they're what the cron's
        // continuation, the state classifier, and the strategist gates
        // all key off going forward.
        const patch = {
          updated_at: new Date().toISOString(),
          meta_delivery_status: details.deliveryStatus ?? null,
          meta_operation_status: details.operationStatus ?? null,
          meta_match_count_is_floor: isFloor,
        };
        if (freshCount !== row.meta_match_count) {
          patch.meta_match_count = freshCount;
        }
        await adminClient
          .from("customer_lists")
          .update(patch)
          .eq("id", row.id)
          .eq("user_id", userId);

        // Notification trigger keys off Meta's signals, not our threshold.
        // Two distinct moments matter for the user:
        //   1. matching → ready (delivery 200): "your audience is ready"
        //   2. matching → too small (delivery 300): "your audience didn't
        //      have enough matches" — needs separate UX so the user knows
        //      to re-upload, not just keep waiting.
        const wasInProgress =
          row.meta_operation_status == null ||
          row.meta_operation_status === OP_STATUS_MATCHING;
        const isDone = details.operationStatus === OP_STATUS_DONE;
        if (wasInProgress && isDone) {
          if (details.deliveryStatus === DELIVERY_STATUS_READY) {
            flipped++;
            await fireAudienceReadyNotification(adminClient, {
              userId,
              list: row,
              matchCount: freshCount,
              isFloor,
            });
          } else if (details.deliveryStatus === DELIVERY_STATUS_TOO_SMALL) {
            await fireAudienceTooSmallNotification(adminClient, {
              userId,
              list: row,
            });
          }
        }
      } catch (err) {
        // Detect Meta rate limits and bail this user's queue early — better
        // to leave the rest for the next cron run than burn the deadline on
        // calls that will all 429.
        const code = err?.code ?? err?.response?.error?.code;
        const status = err?.status ?? err?.response?.status;
        if (META_RATE_LIMIT_CODES.has(Number(code)) || status === 429) {
          rateLimitedThisUser = true;
          errors.push({ userId, listId: row.id, error: `rate_limited: ${err.message}` });
          break;
        }
        console.warn(`[cron:sync-audience-matching] poll failed (list ${row.id}):`, err.message);
        errors.push({ userId, listId: row.id, error: err.message });
      }
    }

    if (rateLimitedThisUser) continue; // already broke inner; move on
  }

  await recordCronRun({
    name: "sync-audience-matching",
    startedAt,
    processed: polled,
    errors,
    details: { candidates: candidates.length, flipped, truncated },
  });

  return NextResponse.json({
    ok: true,
    candidates: candidates.length,
    polled,
    flipped,
    truncated,
    errors,
    took_ms: Date.now() - startedAt,
  });
}

/**
 * Insert in-app notification + send email (gated on the user's email
 * preferences via maybeSendAlert). Dedups against any existing unread
 * "audience_ready" notification for the same list_id — survives audience
 * name collisions and prevents repeats if the row's count flips back below
 * threshold and then up again.
 */
async function fireAudienceReadyNotification(adminClient, { userId, list, matchCount, isFloor }) {
  const title = `Your audience "${list.name || "Untitled list"}" is ready`;
  // When Meta hides the exact count under its 1000 privacy floor, we never
  // surface a number — saying "matched 1,000" when it could be 50 is a lie
  // the rest of the system depends on us not telling.
  const body = isFloor
    ? `Meta finished matching your list. Ready to use for your next campaign — or update an existing plan that's still cold-only.`
    : `Meta finished matching ${matchCount?.toLocaleString?.() ?? matchCount} customers from your list. Ready to use for your next campaign — or update an existing plan that's still cold-only.`;

  // Dedup on metadata.list_id — stable identifier, not affected by name
  // collisions or body-text drift. Requires the notifications.metadata
  // column added in 20260511_notifications_metadata.sql.
  const { data: existing } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("is_read", false)
    .eq("type", "audience_ready")
    .contains("metadata", { list_id: list.id })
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
      metadata: { list_id: list.id, match_count: isFloor ? null : matchCount, is_floor: !!isFloor },
    });

  // Email — gated on user's email_preferences.audience_ready (defaults to true).
  // Fire-and-forget; failures are logged inside maybeSendAlert.
  maybeSendAlert(adminClient, userId, "audience_ready", {
    title,
    body,
    campaignName: null,
  });
}

/**
 * Fired when Meta finishes matching but the audience is too small to deliver
 * (delivery_status 300). Without this, the user uploads a list, the cron
 * stops polling, and the UI just goes quiet — no signal that they need to
 * either grow the list or skip the customer-list option. Distinct dedup
 * type from audience_ready so a list that flips small → grown → ready
 * still gets the ready notification.
 */
async function fireAudienceTooSmallNotification(adminClient, { userId, list }) {
  const title = `Your audience "${list.name || "Untitled list"}" is too small`;
  const body = `Meta finished matching your list but didn't find enough customers to deliver ads. You can upload a bigger list, or skip the customer-list step and run cold prospecting.`;

  const { data: existing } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("is_read", false)
    .eq("type", "audience_too_small")
    .contains("metadata", { list_id: list.id })
    .limit(1);
  if (existing && existing.length > 0) return;

  await adminClient
    .from("notifications")
    .insert({
      user_id: userId,
      conversation_id: null,
      title,
      body,
      type: "audience_too_small",
      is_read: false,
      metadata: { list_id: list.id },
    });

  maybeSendAlert(adminClient, userId, "audience_too_small", {
    title,
    body,
    campaignName: null,
  });
}
