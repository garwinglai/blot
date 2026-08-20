/**
 * Notify the user once when a pushed campaign's ads clear Meta review.
 *
 * Meta reviews ads at CREATION (on push), even while everything is paused — not
 * at go-live. There is no "approved" webhook (only ad_review_feedback, which
 * fires on REJECTION and is handled in /api/webhooks/meta), so approval is
 * detected by polling each ad's effective_status: PENDING_REVIEW / IN_PROCESS
 * (still in review, even while paused) -> an approved state (ACTIVE if the user
 * went live, or a paused state if they haven't yet).
 *
 * The poll window opens at push (campaigns.pushed_at) and is bounded to 4 days.
 * Review almost always finishes inside 24h, and a campaign drops out for good the
 * moment its approval notification exists — so polling stops per campaign once
 * detected. Rejected/stuck campaigns simply age out of the window.
 *
 * Driven by the hourly cron /api/cron/sync-ad-review.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { AD_READ_STATUSES } from "../statusFilters";
import { AD_REVIEW_PENDING_STATES } from "@/lib/ads/adReviewStatus";

const LOOKBACK_MS = 4 * 86400000;
const NOTIF_TYPE = "meta_review_approved";
const REJECTED_NOTIF_TYPE = "meta_review_rejected";

// Ad cleared review and is approved — whether live (ACTIVE / WITH_ISSUES) or
// still paused because the user chose "go live later".
const APPROVED_STATES = new Set([
  "ACTIVE", "WITH_ISSUES", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED",
]);
// Ad is still in Meta's review queue. effective_status surfaces these even while
// the ad is paused (review gates delivery), so their absence is our approval cue.
// Shared with the header chip that reports review live, so the cron and the
// screen can never disagree about which ads are still waiting.
const PENDING_STATES = AD_REVIEW_PENDING_STATES;

/**
 * Cheap gate for the cron: which users currently have a pushed campaign still in
 * its review window with no approval notification yet. Two indexed DB queries,
 * zero Meta calls. Returns [] (cron exits) once everything is settled.
 *
 * @returns {string[]} distinct user_ids with a campaign awaiting review
 */
export async function listUsersAwaitingReview(supabase) {
  const candidates = await fetchReviewCandidates(supabase);
  if (candidates.length === 0) return [];

  const done = await fetchAlreadyNotified(supabase, candidates.map((c) => c.id));
  const userIds = new Set();
  for (const c of candidates) {
    if (!done.has(c.id)) userIds.add(c.user_id);
  }
  return [...userIds];
}

/**
 * @returns {{ approved: { campaignId: string, name: string }[] }}
 */
export async function syncAdReviewStatus(supabase, userId, accessToken, adAccountId) {
  const since = new Date(Date.now() - LOOKBACK_MS).toISOString();

  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("id, name, meta_campaign_id")
    .eq("user_id", userId)
    .eq("source", "blot")
    .not("meta_campaign_id", "is", null)
    .gte("pushed_at", since);

  if (!campaigns || campaigns.length === 0) return { approved: [] };

  const client = createMetaClient(accessToken);
  const approved = [];

  for (const campaign of campaigns) {
    // Already told the user this campaign's ads were approved — never refire.
    const { data: existing } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("campaign_id", campaign.id)
      .eq("type", NOTIF_TYPE)
      .maybeSingle();
    if (existing) continue;

    let ads = [];
    try {
      // Archived ads are left out: one an owner removed mid-review would otherwise
      // hold the campaign in "pending" forever, or read as "every ad was rejected".
      const res = await client.request(`/${campaign.meta_campaign_id}/ads`, {
        params: {
          fields: "id,effective_status",
          limit: 200,
          effective_status: JSON.stringify(AD_READ_STATUSES),
        },
      });
      ads = res.data || [];
    } catch (err) {
      console.warn(`[syncAdReview] ad fetch failed for ${campaign.meta_campaign_id}:`, err.message);
      continue;
    }
    if (ads.length === 0) continue;

    // Review is done once nothing is still pending and at least one ad passed.
    const anyPending = ads.some((a) => PENDING_STATES.has(a.effective_status));
    const anyApproved = ads.some((a) => APPROVED_STATES.has(a.effective_status));

    if (!anyApproved) {
      // Nothing approved. Still pending → wait. Otherwise review finished with
      // every ad rejected → the campaign can't deliver, notify once. We can't
      // rely on the rejection webhook for this: it fires per-ad and only when the
      // app's webhook subscription is configured, so a campaign can otherwise go
      // fully rejected silently while the dashboard still reads "live".
      if (!anyPending) await notifyAllRejectedOnce(supabase, userId, campaign);
      continue;
    }
    if (anyPending) continue; // some approved, some still in review — wait for the full set

    const title = "Your ads passed Meta review";
    const body = `Meta finished reviewing your ads for "${campaign.name}" and approved them. Open the campaign to go live or check performance.`;

    const { error } = await supabase.from("notifications").insert({
      user_id: userId,
      campaign_id: campaign.id,
      title,
      body,
      type: NOTIF_TYPE,
      is_critical: false,
      metadata: { campaign_name: campaign.name },
    });
    if (error) {
      console.warn(`[syncAdReview] notification insert failed for ${campaign.id}:`, error.message);
      continue;
    }

    approved.push({ campaignId: campaign.id, name: campaign.name });
  }

  return { approved };
}

// ── Helpers ──

// One critical notification when a campaign's ads were all rejected at review.
// Deduped on its own type so it fires once and never collides with the approval poll.
async function notifyAllRejectedOnce(supabase, userId, campaign) {
  const { data: existing } = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaign.id)
    .eq("type", REJECTED_NOTIF_TYPE)
    .maybeSingle();
  if (existing) return;

  const body = `Meta reviewed the ads for "${campaign.name}" and didn't approve any of them, so the campaign can't deliver. Open it in Blot to see why and fix or replace the ads.`;
  const { error } = await supabase.from("notifications").insert({
    user_id: userId,
    campaign_id: campaign.id,
    title: "Your ads were rejected by Meta",
    body,
    type: REJECTED_NOTIF_TYPE,
    is_critical: true,
    metadata: { campaign_name: campaign.name },
  });
  if (error) {
    console.warn(`[syncAdReview] rejected notification insert failed for ${campaign.id}:`, error.message);
  }
}

async function fetchReviewCandidates(supabase) {
  const since = new Date(Date.now() - LOOKBACK_MS).toISOString();
  const { data } = await supabase
    .from("campaigns")
    .select("id, user_id")
    .eq("source", "blot")
    .not("meta_campaign_id", "is", null)
    .gte("pushed_at", since);
  return data || [];
}

async function fetchAlreadyNotified(supabase, campaignIds) {
  const { data } = await supabase
    .from("notifications")
    .select("campaign_id")
    .eq("type", NOTIF_TYPE)
    .in("campaign_id", campaignIds);
  return new Set((data || []).map((n) => n.campaign_id));
}
