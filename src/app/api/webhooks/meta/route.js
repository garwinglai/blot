/**
 * POST/GET /api/webhooks/meta
 * Meta webhook endpoint for ad account events.
 * GET: verification handshake. POST: signed event payloads.
 *
 * Fields handled: effective_status, with_issues_ad_objects, in_process_ad_objects. Each is a
 * ping about one ad, ad set or campaign, handled in services/alerts/webhook (reads the object's
 * current state, same detection and emails as the hourly spend watch).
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
      for (const change of entry.changes || []) {
        try {
          if (WEBHOOK_FIELDS.has(change.field)) {
            const res = await handleAdObjectChange(supabase, adAccountId, change.value, { field: change.field });
            console.log(`[webhook:meta] ${change.field} on ${adAccountId}:`, JSON.stringify(res));
          } else {
            console.log(
              `[webhook:meta] unhandled field: ${change.field}`,
              JSON.stringify(change.value ?? {}).slice(0, 500)
            );
          }
        } catch (err) {
          console.error(`[webhook:meta] ${change.field} on ${adAccountId} failed:`, err.message);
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
