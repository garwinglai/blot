/**
 * POST/GET /api/webhooks/meta
 * Meta webhook endpoint for real-time ad account events.
 * GET: verification handshake. POST: signed event payloads.
 */

import crypto from "crypto";
import { createAdminClient } from "@/services/database/admin";
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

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

  const supabase = createAdminClient();

  try {
    const payload = JSON.parse(rawBody);

    for (const entry of payload.entry || []) {
      const adAccountId = entry.id;
      for (const change of entry.changes || []) {
        switch (change.field) {
          case "with_issues_ad_objects":
            await handleAdObjectIssue(change.value, adAccountId, supabase);
            break;
          case "ad_review_feedback":
            await handleAdRejection(change.value, adAccountId, supabase);
            break;
          case "account_status":
            await handleAccountRestriction(change.value, adAccountId, supabase);
            break;
          case "spend_cap":
            await handleSpendCap(change.value, adAccountId, supabase);
            break;
          default:
            console.log(
              `[webhook:meta] unhandled field: ${change.field}`,
              JSON.stringify(change.value ?? {}).slice(0, 500)
            );
        }
      }
    }
  } catch (err) {
    console.error("[webhook:meta] handler error:", err.message);
  }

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

// ── Event handlers ──

/**
 * `with_issues_ad_objects` is the field Meta actually exposes on the ad account object. It fires
 * when a campaign, ad set, or ad flips to WITH_ISSUES, and carries one object per change:
 * { id, level: AD | AD_SET | CAMPAIGN, error_code, error_summary, error_message }.
 *
 * Only level AD names a `generated_ads` row. AD_SET and CAMPAIGN issues have no row to mark, so
 * they go straight to the owner as account-level news.
 */
async function handleAdObjectIssue(value, adAccountId, supabase) {
  const objectId = value?.id;
  if (!objectId) {
    console.warn("[webhook:meta] with_issues_ad_objects missing id");
    return;
  }

  // Meta's own words for what's wrong beat anything generic we could write.
  const reason = value?.error_summary || value?.error_message || null;

  if (value?.level === "AD") {
    await handleAdRejection({ ad_id: objectId }, adAccountId, supabase, reason);
    return;
  }

  const users = await lookupUsersByAdAccount(adAccountId, supabase);
  if (users.length === 0) return;

  const label = value?.level === "CAMPAIGN" ? "campaign" : "ad set";
  const title = `Meta flagged your ${label}`;
  const body = reason
    ? `Meta flagged a problem with one of your ${label}s: ${reason}`
    : `Meta flagged a problem with one of your ${label}s and it may stop delivering. Open the campaign to see what needs fixing.`;

  for (const { user_id } of users) {
    await supabase.from("notifications").insert({
      user_id,
      title,
      body,
      type: "meta_webhook",
      is_critical: true,
    });
    maybeSendAlert(supabase, user_id, "account_issues", { title, body });
  }

  console.log(
    `[webhook:meta] ${value?.level} ${objectId} with issues: notified ${users.length} user(s)`
  );
}

async function handleAdRejection(value, adAccountId, supabase, reason = null) {
  const metaAdId = value?.ad_id;
  if (!metaAdId) {
    console.warn("[webhook:meta] ad_review_feedback missing ad_id");
    return;
  }

  const { data: ad } = await supabase
    .from("generated_ads")
    .select("id, user_id, experiment_id")
    .eq("meta_ad_id", String(metaAdId))
    .maybeSingle();

  if (!ad) {
    console.log(`[webhook:meta] ad rejection: no matching ad for meta_ad_id ${metaAdId}`);
    return;
  }

  await supabase.from("generated_ads").update({ status: "rejected" }).eq("id", ad.id);

  // Resolve campaign_id via creative_experiments
  let campaignId = null;
  if (ad.experiment_id) {
    const { data: exp } = await supabase
      .from("creative_experiments")
      .select("campaign_id")
      .eq("id", ad.experiment_id)
      .maybeSingle();
    campaignId = exp?.campaign_id || null;
  }

  const rejectionBody = reason
    ? `Meta rejected your ad: ${reason} Chat with Blot to fix it or swap in a replacement.`
    : "Your ad was rejected during Meta review. Common reasons include restricted content, misleading claims, or landing page issues. Chat with Blot to review and fix it.";

  await supabase.from("notifications").insert({
    user_id: ad.user_id,
    campaign_id: campaignId,
    title: "Ad rejected by Meta",
    body: rejectionBody,
    type: "meta_webhook",
    is_critical: true,
  });

  maybeSendAlert(supabase, ad.user_id, "ad_rejections", {
    title: "Ad rejected by Meta",
    body: rejectionBody,
  });

  // Write to campaign audit log for permanent Blot memory
  if (campaignId) {
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id")
      .eq("campaign_id", campaignId)
      .maybeSingle();
    if (plan) {
      appendAuditEntry(supabase, plan.id, {
        action: "ad_rejected",
        meta_ad_id: String(metaAdId),
        by: "meta_webhook",
      }).catch((err) => console.warn("[webhook:meta] audit log write failed:", err.message));
    }
  }

  console.log(`[webhook:meta] ad rejection: notified user ${ad.user_id}, ad ${metaAdId}`);
}

async function handleAccountRestriction(value, adAccountId, supabase) {
  const users = await lookupUsersByAdAccount(adAccountId, supabase);
  if (users.length === 0) return;

  for (const { user_id } of users) {
    const restrictionBody = "Your Meta ad account has been restricted and active campaigns may be paused. This is usually a policy flag. Chat with Blot for next steps on filing an appeal.";
    await supabase.from("notifications").insert({
      user_id,
      title: "Meta ad account restricted",
      body: restrictionBody,
      type: "meta_webhook",
      is_critical: true,
    });
    maybeSendAlert(supabase, user_id, "account_issues", {
      title: "Meta ad account restricted",
      body: restrictionBody,
    });
  }

  console.log(`[webhook:meta] account restriction: notified ${users.length} user(s) for ${adAccountId}`);
}

async function handleSpendCap(value, adAccountId, supabase) {
  const users = await lookupUsersByAdAccount(adAccountId, supabase);
  if (users.length === 0) return;

  for (const { user_id } of users) {
    const spendCapBody = "Your Meta ad account has hit its spending limit and ads have stopped delivering. You can raise the cap in Meta Business Settings or chat with Blot to adjust your strategy.";
    await supabase.from("notifications").insert({
      user_id,
      title: "Meta spend cap reached",
      body: spendCapBody,
      type: "meta_webhook",
      is_critical: true,
    });
    maybeSendAlert(supabase, user_id, "performance_alerts", {
      title: "Meta spend cap reached",
      body: spendCapBody,
    });
  }

  console.log(`[webhook:meta] spend cap: notified ${users.length} user(s) for ${adAccountId}`);
}

// ── Helpers ──

// Meta sends the bare numeric account id on ad-account webhooks (entry.id), but we
// store it with the `act_` prefix (from the Graph API's a.id). Match both forms so a
// restriction / spend-cap event doesn't silently fail to find its owner.
function adAccountCandidates(adAccountId) {
  if (!adAccountId) return [];
  const bare = String(adAccountId).replace(/^act_/, "");
  return [bare, `act_${bare}`];
}

async function lookupUsersByAdAccount(adAccountId, supabase) {
  const candidates = adAccountCandidates(adAccountId);
  if (candidates.length === 0) return [];
  const { data } = await supabase
    .from("user_integrations")
    .select("user_id")
    .in("ad_account_id", candidates)
    .eq("platform", "meta")
    .eq("is_active", true);
  return data || [];
}

// ── Exports for testing ──

export const _testExports = {
  verifySignature,
  handleAdObjectIssue,
  handleAdRejection,
  handleAccountRestriction,
  handleSpendCap,
  lookupUsersByAdAccount,
  adAccountCandidates,
};
