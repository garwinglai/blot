/**
 * POST/GET /api/webhooks/meta
 * Meta webhook endpoint for ad account events.
 * GET: verification handshake. POST: signed event payloads.
 *
 * Fields handled: effective_status (delivered as "field_changed"), with_issues_ad_objects,
 * in_process_ad_objects. Each is a ping about one ad, ad set or campaign, handled in
 * services/alerts/webhook (reads the object's current state, same detection and emails as the
 * hourly spend watch). A status change or finished publish also runs the review check
 * (services/meta/campaigns/reviewPing), so "your ads are live" goes out without waiting an hour.
 *
 * ⚠️ NOTHING ARRIVES UNLESS EACH AD ACCOUNT IS CONNECTED to the app (POST
 * /act_{id}/subscribed_apps, done on Meta connect, see webhookSubscription.js) AND the fields are
 * subscribed in the App Dashboard. Until 2026-10-07 no account was ever connected, and three of
 * the four handlers here listened for fields Meta never sends (ad_review_feedback,
 * account_status, spend_cap). Those were deleted.
 */

import crypto from "crypto";
import { after } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { handleAdObjectChange, WEBHOOK_FIELDS } from "@/services/alerts/webhook/handleAdObjectChange";
import { normalizeChange, mayEndReview } from "@/services/alerts/webhook/normalizeChange";
import { handleReviewPing } from "@/services/meta/campaigns/reviewPing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ── GET: Meta verification challenge ──

export async function GET(request) {
  const params = request.nextUrl.searchParams;
  const mode = params.get("hub.mode");
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");

  if (mode === "subscribe" && token === process.env.META_WEBHOOK_VERIFY_TOKEN) {
    console.log("[webhook:meta] verification succeeded");
    return new Response(challenge, { status: 200 });
  }

  console.warn("[webhook:meta] verification failed: token mismatch");
  return new Response("Forbidden", { status: 403 });
}

// ── POST: Signed event payloads ──

export async function POST(request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifySignature(rawBody, signature)) {
    console.error("[webhook:meta] signature verification failed");
    return new Response("ok", { status: 200 });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch (err) {
    console.error("[webhook:meta] bad payload:", err.message);
    return new Response("ok", { status: 200 });
  }

  // Answer Meta at once and do the Meta lookups after: a slow webhook endpoint gets retried
  // or dropped, and each change below reads Meta at least once.
  after(async () => {
    const supabase = createAdminClient();
    for (const entry of payload.entry || []) {
      const adAccountId = entry.id;
      let reviewPing = false;
      for (const raw of entry.changes || []) {
        // effective_status arrives as "field_changed" (see normalizeChange).
        const { field, value } = normalizeChange(raw);
        try {
          if (WEBHOOK_FIELDS.has(field)) {
            const res = await handleAdObjectChange(supabase, adAccountId, value, { field });
            console.log(`[webhook:meta] ${field} on ${adAccountId}:`, JSON.stringify(res));
          } else {
            console.log(
              `[webhook:meta] unhandled field: ${raw?.field}`,
              JSON.stringify(raw?.value ?? {}).slice(0, 500)
            );
          }
        } catch (err) {
          console.error(`[webhook:meta] ${field} on ${adAccountId} failed:`, err.message);
        }
        if (mayEndReview(field)) reviewPing = true;
      }
      // Once per account, however many of its ads changed in this delivery.
      if (reviewPing) {
        try {
          const res = await handleReviewPing(supabase, adAccountId);
          console.log(`[webhook:meta] review check on ${adAccountId}:`, JSON.stringify(res));
        } catch (err) {
          console.error(`[webhook:meta] review check on ${adAccountId} failed:`, err.message);
        }
      }
    }
  });

  return new Response("ok", { status: 200 });
}

// ── Signature verification ──

function verifySignature(rawBody, signature, secret = process.env.META_APP_SECRET) {
  if (!signature || !secret) return false;
  const expected = "sha256=" + crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  } catch {
    return false;
  }
}

export const _testExports = { verifySignature };
