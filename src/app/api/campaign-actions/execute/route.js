/**
 * POST /api/campaign-actions/execute
 *
 * Executes pause/resume/scale/duplicate/revert on Meta after HITL approval.
 * Also logs dismissals (action_type='dismissed') with a user-picked snooze.
 *
 * Authorization: verifies the entity belongs to the authenticated user via
 *   - campaign: campaigns.meta_campaign_id + user_id
 *   - adset/ad: campaign_metrics_daily.entity_id + user_id → parent campaign
 *   - Fallback for adset: plan_data.campaigns[].ad_sets[].meta_adset_id
 *
 * Every mutation attempt writes a decision_log row. Scale additionally appends to
 * plan_data.scaling_history and mirrors the new budget into
 * plan_data.campaigns[].ad_sets[].budget_cents. Duplicate clones the source
 * plan into a new draft campaign_plans row.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { humanizeMetaError } from "@/services/meta/humanizeMetaError";
import { updateCampaign, copyCampaign, archiveCampaign, setAccountSpendCap } from "@/services/meta/campaigns/write";
import { getAdAccountSpendingStatus, getParentCampaignId } from "@/services/meta/campaigns/read";
import { syncAgentsToCampaignStatus } from "@/services/scheduler/campaignAgents";
import { updateAdSet, archiveAdSet } from "@/services/meta/adsets/write";
import { getAdSet } from "@/services/meta/adsets/read";
import { bulkUpdateAds, archiveAd, addCreativeToAdSet, addCarouselToAdSet, addVideoToAdSet } from "@/services/meta/ads/write";
import { fetchPageId, fetchInstagramUserId } from "@/services/meta/campaigns/push";
import { fetchLiveAdSetIdentity } from "@/services/meta/identity/liveAdSetIdentity";
import { resolvePageAccessToken } from "@/services/meta/pages";
import { fetchOrCreatePageBackedInstagramAccount } from "@/services/meta/instagram/pageBackedInstagram";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { snapshotEntityMetrics } from "@/services/analysis/snapshotEntityMetrics";
import { syncAdSetBudget, syncCampaignBudget } from "@/lib/ads/plan/planBudgetSync";
import { buildAdName } from "@/lib/ads/plan/naming";

const VALID_ACTIONS = new Set(["pause", "resume", "scale", "duplicate", "revert", "archive", "edit_adset", "add_creative", "set_account_spend_cap", "dismissed"]);
const VALID_ENTITY_TYPES = new Set(["campaign", "adset", "ad", "account"]);

// Which report-recommendation action_types a given executed action fulfills. When the action
// lands on Meta, its campaign's matching pending recommendation card(s) get marked executed so
// the report shows them complete (checkmark) instead of still-actionable — closing the loop.
const FULFILLS_RECOMMENDATIONS = {
  scale: ["scale_budget", "reduce_budget", "budget_change_under_20pct", "budget_change_over_20pct"],
  pause: ["kill_ad", "kill_adset", "pause_campaign"],
  resume: ["unpause_campaign"],
  archive: ["kill_ad", "kill_adset"],
  edit_adset: ["placement_edit"],
  add_creative: ["refresh_creative"],
};

export async function POST(request) {
  const startedAt = new Date().toISOString();

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { action_type, entity_type, entity_id, params, timeZone } = body || {};
  const actionParams = params || {};

  if (!action_type || !VALID_ACTIONS.has(action_type)) {
    return NextResponse.json({ error: "Invalid action_type" }, { status: 400 });
  }
  if (action_type !== "dismissed") {
    if (!entity_type || !VALID_ENTITY_TYPES.has(entity_type)) {
      return NextResponse.json({ error: "Invalid entity_type" }, { status: 400 });
    }
    if (!entity_id) {
      return NextResponse.json({ error: "entity_id required" }, { status: 400 });
    }
  }

  const { user, supabase, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Dismissal: no Meta mutation, just snooze logging.
  if (action_type === "dismissed") {
    await supabase.from("decision_log").insert({
      user_id: user.id,
      campaign_id: actionParams.campaign_id || null,
      action_type: "dismissed",
      entity_type: entity_type || null,
      entity_id: entity_id || null,
      params: actionParams,
      executed_at: startedAt,
    });
    return NextResponse.json({ success: true, action: "dismissed" });
  }

  // Meta integration first — ownership resolution for an ad/ad set may need to ask Meta for its
  // parent campaign (the local metrics cache isn't reliable; e.g. cron hasn't run).
  const { integration, error: metaErr, status: metaStatus } = await getMetaIntegration();
  if (metaErr || !integration) {
    return NextResponse.json({ error: metaErr || "Meta not connected" }, { status: metaStatus || 502 });
  }
  const accessToken = integration.access_token;
  const adAccountId = integration.ad_account_id;

  // Ownership: resolve the entity's parent campaign and confirm it belongs to this user.
  const ownership = await verifyOwnership(supabase, user.id, entity_type, entity_id, accessToken);
  if (!ownership.ok) {
    return NextResponse.json({ error: "Entity not found or not yours" }, { status: 403 });
  }
  const { parentMetaCampaignId, campaignRow } = ownership;

  // Auto-resolve plan_id from the Blot campaigns row so the AI doesn't need to
  // pass it. Imported campaigns have no linked plan — that's fine, scale/revert
  // will skip the scaling_history write in that case.
  let resolvedPlanId = actionParams.plan_id || null;
  if (!resolvedPlanId && campaignRow?.id) {
    const { data: planLink } = await supabase
      .from("campaign_plans")
      .select("id")
      .eq("user_id", user.id)
      .eq("campaign_entity_id", campaignRow.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    resolvedPlanId = planLink?.id || null;
  }
  const enrichedParams = { ...actionParams, plan_id: resolvedPlanId };

  let result = null;
  let errorMessage = null;
  let caughtError = null;
  let newPlanId = null;

  try {
    switch (action_type) {
      case "pause":
        result = await executeStatusChange({
          supabase, userId: user.id, accessToken,
          entity_type, entity_id, campaignRow, status: "PAUSED",
          resumeSchedule: enrichedParams.resume_at && entity_type === "campaign"
            ? { resume_at: enrichedParams.resume_at, resume_reason: enrichedParams.resume_reason || null }
            : null,
        });
        break;

      case "resume":
        result = await executeStatusChange({
          supabase, userId: user.id, accessToken,
          entity_type, entity_id, campaignRow, status: "ACTIVE",
          clearResumeSchedule: entity_type === "campaign",
        });
        break;

      case "scale":
        result = await executeScale({
          supabase, userId: user.id, accessToken,
          entity_type, entity_id, actionParams: enrichedParams, parentMetaCampaignId,
        });
        break;

      case "revert":
        // Revert is a scale with the previous budget. Also marks the history entry.
        result = await executeRevert({
          supabase, userId: user.id, accessToken,
          entity_type, entity_id, actionParams: enrichedParams, parentMetaCampaignId,
        });
        break;

      case "duplicate": {
        const dup = await executeDuplicate({
          supabase, userId: user.id, accessToken, adAccountId,
          entity_id, actionParams: enrichedParams, sourceCampaignRow: campaignRow,
        });
        result = dup.result;
        newPlanId = dup.newPlanId;
        break;
      }

      case "archive":
        result = await executeArchive({
          supabase, userId: user.id, accessToken,
          entity_type, entity_id, campaignRow,
        });
        break;

      case "edit_adset":
        result = await executeEditAdSet({ accessToken, entity_id, actionParams: enrichedParams });
        break;

      case "add_creative":
        result = await executeAddCreative({
          accessToken, adAccountId, entity_id, actionParams: enrichedParams,
          timeZone: typeof timeZone === "string" ? timeZone : null,
          integrationMetadata: integration.metadata || null,
        });
        break;

      case "set_account_spend_cap":
        // Always the user's OWN account (adAccountId from their integration), never entity_id.
        result = await executeSetSpendCap({ accessToken, adAccountId, actionParams: enrichedParams });
        break;

      default:
        return NextResponse.json({ error: "Unhandled action_type" }, { status: 400 });
    }
  } catch (err) {
    errorMessage = err?.message || String(err);
    caughtError = err;
    console.error(`[campaign-actions] ${action_type} failed:`, errorMessage);
  }

  dogfoodLog(
    `[BLOT DOGFOOD] campaign-action executed: ${action_type} ${entity_type} ${entity_id} → ${errorMessage ? `FAILED: ${errorMessage}` : "OK on Meta"}`,
  );

  // Snapshot the acted entity's own metrics as the "before" for outcome measurement.
  // Account-level actions (spend cap) have no ledger entity → {}.
  const preMetrics = await snapshotEntityMetrics(supabase, user.id, entity_type, entity_id);

  // Always write a decision_log row — success or failure
  await supabase.from("decision_log").insert({
    user_id: user.id,
    campaign_id: parentMetaCampaignId || null,
    action_type,
    entity_type,
    entity_id,
    pre_metrics: preMetrics,
    params: actionParams,
    result: result || null,
    error: errorMessage,
    executed_at: errorMessage ? null : startedAt,
  });

  // Creative memory: a refresh ad added from chat has no generated_ads row, so record it
  // against its Meta id. The analyzer's live-ad → angle/hook join (fetchCreativeAngles)
  // can then attribute the result to its angle. Best-effort: the ad is already live, so
  // a bookkeeping failure must never surface as a failed push.
  if (!errorMessage && action_type === "add_creative" && result?.adId) {
    try {
      await recordRefreshCreative({
        supabase, userId: user.id, result,
        actionParams: enrichedParams, parentMetaCampaignId,
      });
    } catch (recErr) {
      console.warn("[campaign-actions] creative record failed:", recErr.message);
    }
  }

  // Append to plan_audit for plan-level visibility (uses the resolved id so
  // imported campaigns without a plan simply skip this step cleanly)
  if (!errorMessage && resolvedPlanId) {
    try {
      await appendAuditEntry(supabase, resolvedPlanId, {
        action: action_type,
        reason: actionParams.reason || null,
        entity_type,
        entity_id,
        trigger: actionParams.is_proactive ? "blot_recommended" : "user_initiated",
        action_type: "hitl_approved",
        by: "blot",
      });
    } catch (auditErr) {
      console.warn("[campaign-actions] audit append failed:", auditErr.message);
    }
  }

  // Close the recommendation loop: a successful action fulfills its campaign's matching pending
  // recommendation card(s). Mark them executed so the report renders them complete (checkmark,
  // Ask-Blot only) instead of still offering Next. Best-effort — never blocks the response.
  const fulfilledTypes = FULFILLS_RECOMMENDATIONS[action_type];
  if (!errorMessage && parentMetaCampaignId && fulfilledTypes?.length) {
    let markQuery = supabase
      .from("lifecycle_actions")
      .update({ status: "executed", executed_at: startedAt })
      .eq("user_id", user.id)
      .eq("campaign_id", parentMetaCampaignId)
      .eq("status", "pending")
      .in("action_type", fulfilledTypes);
    // Scope to the exact entity acted on, so pausing one fatigued ad doesn't mark every kill_ad
    // card in the campaign done. Campaign-level budget recs store entity_id == campaign, so this
    // still matches them; it only narrows the multi-card (per-ad / per-ad-set) case.
    if (entity_id) markQuery = markQuery.eq("entity_id", entity_id);
    const { error: markErr } = await markQuery;
    if (markErr) console.warn("[campaign-actions] mark recommendation executed failed:", markErr.message);
  }

  if (errorMessage) {
    // decision_log keeps the raw errorMessage for debugging; the user gets a plain,
    // actionable version (policy / budget / billing / disabled account mapped).
    return NextResponse.json({ success: false, error: humanizeMetaError(caughtError) }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    action: action_type,
    entity_type,
    entity_id,
    // ⚠️ The client needs the parent campaign to refresh anything. Campaign-scoped views are
    // keyed by the CAMPAIGN (`adsets?campaignId=…`, `ads?campaignId=…`), so a client matching
    // on the ad id it sent revalidates nothing. Only verifyOwnership knows the parent. Null
    // for account-level actions.
    campaign_id: parentMetaCampaignId || null,
    result,
    ...(newPlanId && { new_plan_id: newPlanId }),
  });
}

// ── Authorization ──────────────────────────────────────────────────────────

async function verifyOwnership(supabase, userId, entityType, entityId, accessToken = null) {
  if (entityType === "account") {
    // The spend cap is always set on the user's OWN connected account — executeSetSpendCap
    // uses the integration's ad_account_id, never a client-supplied value — so ownership is
    // inherent and there's no campaign parent.
    return { ok: true, parentMetaCampaignId: null, campaignRow: null };
  }
  if (entityType === "campaign") {
    const { data } = await supabase
      .from("campaigns")
      .select("id, meta_campaign_id, name, status, user_id")
      .eq("meta_campaign_id", entityId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      return { ok: true, parentMetaCampaignId: data.meta_campaign_id, campaignRow: data };
    }
    return { ok: false };
  }

  // adset / ad — first try campaign_metrics_daily (written by cron with user_id)
  const { data: metricRow } = await supabase
    .from("campaign_metrics_daily")
    .select("campaign_id")
    .eq("user_id", userId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (metricRow?.campaign_id) {
    const { data: campaign } = await supabase
      .from("campaigns")
      .select("id, meta_campaign_id, name, status, user_id")
      .eq("meta_campaign_id", metricRow.campaign_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (campaign) {
      return { ok: true, parentMetaCampaignId: campaign.meta_campaign_id, campaignRow: campaign };
    }
  }

  // Fallback for fresh entities: scan plan_data.campaigns[].ad_sets[].meta_adset_id
  // or plan_data.ad_sets (legacy flat). Only runs for adset; ads aren't in the plan.
  if (entityType === "adset") {
    const { data: plans } = await supabase
      .from("campaign_plans")
      .select("id, campaign_entity_id, plan_data")
      .eq("user_id", userId);
    for (const plan of plans || []) {
      const found = findAdSetInPlan(plan.plan_data, entityId);
      if (found) {
        const { data: campaign } = await supabase
          .from("campaigns")
          .select("id, meta_campaign_id, name, status, user_id")
          .eq("id", plan.campaign_entity_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (campaign) {
          return { ok: true, parentMetaCampaignId: campaign.meta_campaign_id, campaignRow: campaign };
        }
      }
    }
  }

  // Source-of-truth fallback: ask Meta for the entity's parent campaign, then confirm that
  // campaign is one of the user's. Covers ads (and ad sets) that aren't in the local metrics
  // cache or any plan — e.g. campaigns synced from Meta, or before cron has run.
  if (accessToken && (entityType === "ad" || entityType === "adset")) {
    const parentCampaignId = await getParentCampaignId(accessToken, entityId);
    if (parentCampaignId) {
      const { data: campaign } = await supabase
        .from("campaigns")
        .select("id, meta_campaign_id, name, status, user_id")
        .eq("meta_campaign_id", parentCampaignId)
        .eq("user_id", userId)
        .maybeSingle();
      if (campaign) {
        return { ok: true, parentMetaCampaignId: campaign.meta_campaign_id, campaignRow: campaign };
      }
    }
  }

  return { ok: false };
}

function findAdSetInPlan(planData, metaAdSetId) {
  if (!planData) return false;
  const campaigns = planData.campaigns || [];
  for (const c of campaigns) {
    const ads = c.ad_sets || [];
    if (ads.some((a) => a?.meta_adset_id === metaAdSetId)) return true;
  }
  const flat = planData.ad_sets || [];
  if (flat.some((a) => a?.meta_adset_id === metaAdSetId)) return true;
  return false;
}

// ── Status change (pause / resume) ─────────────────────────────────────────
// Semantics: campaign-level pause/resume on Meta does NOT cascade child
// statuses — child ad sets and ads retain their own status and resume with
// their prior state when the parent is re-enabled. This matches Meta's own
// behavior and preserves any deliberate per-entity pauses the user made.
// For ad set pause: child ads stop delivering because the parent is off, but
// their own status is preserved. Same principle for ads under ads sets.

async function executeStatusChange({
  supabase, userId, accessToken,
  entity_type, entity_id, campaignRow, status,
  resumeSchedule = null,       // { resume_at, resume_reason } on timed pauses
  clearResumeSchedule = false, // true on resume to null out the schedule
}) {
  if (entity_type === "campaign") {
    await updateCampaign(accessToken, entity_id, { status });
    // Sync local Blot campaigns.status + any scheduled-resume columns.
    if (campaignRow?.id) {
      const localStatus = status === "PAUSED" ? "paused" : "live";
      const patch = { status: localStatus, updated_at: new Date().toISOString() };
      if (resumeSchedule) {
        patch.resume_at = resumeSchedule.resume_at;
        patch.resume_reason = resumeSchedule.resume_reason;
      } else if (status === "PAUSED") {
        // Pause without a duration clears any prior schedule — the user is
        // overriding their earlier timed pause with an indefinite one.
        patch.resume_at = null;
        patch.resume_reason = null;
      } else if (clearResumeSchedule) {
        patch.resume_at = null;
        patch.resume_reason = null;
      }
      await supabase
        .from("campaigns")
        .update(patch)
        .eq("id", campaignRow.id)
        .eq("user_id", userId);
      // Agents follow the campaign they watch. Only campaign level: pausing one ad set
      // does not stop the campaign, so there is nothing for an agent to stop reporting on.
      await syncAgentsToCampaignStatus(supabase, {
        userId,
        campaignEntityId: campaignRow.id,
        status: localStatus,
        campaignName: campaignRow.name,
        metaCampaignId: campaignRow.meta_campaign_id,
      });
    }
  } else if (entity_type === "adset") {
    await updateAdSet(accessToken, entity_id, { status });
  } else if (entity_type === "ad") {
    await bulkUpdateAds(accessToken, [entity_id], { status });
  }
  return { status, ...(resumeSchedule && { resume_at: resumeSchedule.resume_at }) };
}

// ── Archive (irreversible on Meta) ─────────────────────────────────────────

async function executeArchive({ supabase, userId, accessToken, entity_type, entity_id, campaignRow }) {
  if (entity_type === "campaign") {
    await archiveCampaign(accessToken, entity_id);
    // Local status sync — 'archived' distinguishes user-killed campaigns
    // from 'completed' (planned end date reached).
    if (campaignRow?.id) {
      await supabase
        .from("campaigns")
        .update({ status: "archived", updated_at: new Date().toISOString() })
        .eq("id", campaignRow.id)
        .eq("user_id", userId);
      // Archiving is irreversible on Meta, so its agents are stopped for good — there
      // is no resume path that could bring them back.
      await syncAgentsToCampaignStatus(supabase, {
        userId,
        campaignEntityId: campaignRow.id,
        status: "archived",
        campaignName: campaignRow.name,
        metaCampaignId: campaignRow.meta_campaign_id,
      });
    }
  } else if (entity_type === "adset") {
    await archiveAdSet(accessToken, entity_id);
  } else if (entity_type === "ad") {
    await archiveAd(accessToken, entity_id);
  } else {
    throw new Error(`Cannot archive entity_type=${entity_type}`);
  }
  return { status: "ARCHIVED" };
}

// ── Edit ad set settings (first lever: placements) ──────────────────────────
// Placements (targeting.publisher_platforms / positions) ARE editable in place — a Meta
// "significant edit", so the ad set re-enters learning. (The conversion event is NOT editable in
// place, it is immutable on a published ad set.)
// Meta replaces targeting wholesale on update, so we read the LIVE targeting, apply the placement
// change to the full spec, validate, write, then read back to confirm.

const PLACEMENT_POSITION_KEYS = {
  facebook: "facebook_positions",
  instagram: "instagram_positions",
  audience_network: "audience_network_positions",
  messenger: "messenger_positions",
};

async function executeEditAdSet({ accessToken, entity_id, actionParams }) {
  const { edit, publisher_platforms } = actionParams;
  if (edit !== "placements") throw new Error(`Unsupported ad-set edit: ${edit}`);
  if (!Array.isArray(publisher_platforms) || publisher_platforms.length === 0) {
    throw new Error("publisher_platforms must be a non-empty list");
  }

  const before = await getAdSet(accessToken, entity_id);
  const current = before.targeting?.raw;
  if (!current) throw new Error("Couldn't read the ad set's current targeting.");
  const previous_platforms = current.publisher_platforms || [];

  // Set the platform list; keep positions for platforms that stay, drop them for platforms being
  // removed (send the full targeting spec since Meta replaces it wholesale).
  const targeting = { ...current, publisher_platforms };
  for (const [platform, key] of Object.entries(PLACEMENT_POSITION_KEYS)) {
    if (!publisher_platforms.includes(platform)) delete targeting[key];
  }

  // Pre-flight: Meta validates the placement spec without applying.
  await updateAdSet(accessToken, entity_id, { targeting }, { validateOnly: true });
  // Apply for real, then read back to confirm.
  await updateAdSet(accessToken, entity_id, { targeting });
  const after = await getAdSet(accessToken, entity_id);
  const applied = after.targeting?.raw?.publisher_platforms || [];
  const ok = applied.length === publisher_platforms.length && publisher_platforms.every((p) => applied.includes(p));
  if (!ok) {
    throw new Error(`Meta accepted the change but placements still show ${applied.join(", ") || "unchanged"}. Try again or change it in Ads Manager.`);
  }
  return { edit: "placements", previous_platforms, publisher_platforms: applied };
}

// ── Add a fresh creative to a live ad set (the creative-refresh executor) ────
// Reuses addCreativeToAdSet (upload image → createCreative → createAd). Adding an ad is a
// Meta significant edit → the ad set re-learns (warned on the card). The image is uploaded
// as a durable hash inside addCreativeToAdSet.
//
// ⚠️ THE IDENTITY COMES FROM THE AD SET, NOT THE ACCOUNT. This used to call fetchPageId,
// which reads the account's first promotable Page — so a refresh could post as a different
// advertiser than the ads sitting beside it in the same ad set, and an owner who had since
// changed their Page got it every time. The ads already running are the answer; the account
// default is only the last resort for an ad set with nothing in it yet.

/**
 * A page-backed Instagram id for this Page, or null when we can't get a token
 * that acts as it. Creation is idempotent — Meta hands back the existing one.
 */
async function pageBackedIdentity({ accessToken, pageId, integrationMetadata }) {
  const pageToken = await resolvePageAccessToken(accessToken, pageId, {
    storedPageToken: integrationMetadata?.page_access_token || null,
    storedPageId: integrationMetadata?.page_id || null,
  });
  if (!pageToken) return null;
  const pbia = await fetchOrCreatePageBackedInstagramAccount({ pageAccessToken: pageToken, pageId });
  return pbia.id || null;
}

async function executeAddCreative({
  accessToken, adAccountId, entity_id, actionParams, timeZone = null, integrationMetadata = null,
}) {
  const { media_type, cards, image_url, video_url, thumbnail_url, message, headline, description, link, cta_type, page_id, instagram_user_id, name, status, angle } = actionParams;
  // {Angle} | {Format} | {Launch date}, the name every Blot ad carries. A refresh has the
  // angle Blot wrote in words, not a motivation, so its words are the angle.
  const adName = name || buildAdName(
    { angle: { label: angle || headline }, media_type: media_type || "image" },
    { timeZone },
  );

  const live = await fetchLiveAdSetIdentity(accessToken, entity_id);
  const pageId = page_id || live.pageId || (await fetchPageId(accessToken, adAccountId));
  if (!pageId) throw new Error("Couldn't resolve a Facebook Page to run the ad under. Connect a page in Settings.");

  // An Instagram account belongs to one Page, so the siblings' account is only
  // reusable when the new ad runs from the same Page they do. Inheriting it is
  // what keeps a refresh looking like the ads around it — including when the
  // launch settled on a page-backed identity.
  const samePageAsSiblings = live.pageId && String(live.pageId) === String(pageId);
  const igUserId = instagram_user_id
    || (samePageAsSiblings ? live.instagramUserId : null)
    || (await fetchInstagramUserId(accessToken, pageId))
    // Last resort, matching the launch path: a page-backed account so the ad has
    // an Instagram identity at all. Without one, Meta serves it on Instagram
    // under the Page but refuses any per-placement rule naming an Instagram
    // position (subcode 1772103).
    || (await pageBackedIdentity({ accessToken, pageId, integrationMetadata }));

  // Video: upload the clip → poll to ready → attach a thumbnail (all inside
  // addVideoToAdSet). Branch BEFORE the image path so a clip never hits /adimages.
  if (media_type === "video" && video_url) {
    const { adId, creativeId } = await addVideoToAdSet(accessToken, adAccountId, {
      adSetId: entity_id,
      videoUrl: video_url,
      thumbnailUrl: thumbnail_url || null,
      message, headline, description, link, ctaType: cta_type,
      pageId, igUserId,
      name: adName,
      status: status || "ACTIVE",
    });
    return { adId, creativeId, adSetId: entity_id };
  }

  // Carousel: each card's image is uploaded to a durable hash inside
  // addCarouselToAdSet, preserving card order.
  if (media_type === "carousel" && Array.isArray(cards) && cards.length >= 2) {
    const { adId, creativeId } = await addCarouselToAdSet(accessToken, adAccountId, {
      adSetId: entity_id,
      cards: cards.map((c) => ({
        imageUrl: c.image_url,
        headline: c.headline,
        description: c.description,
        link: c.link,
        ctaType: cta_type,
      })),
      message, link, ctaType: cta_type,
      pageId, igUserId,
      name: adName,
      status: status || "ACTIVE",
    });
    return { adId, creativeId, adSetId: entity_id };
  }

  if (!image_url) throw new Error("add_creative requires an image.");
  const { adId, creativeId } = await addCreativeToAdSet(accessToken, adAccountId, {
    adSetId: entity_id,
    imageUrl: image_url,
    message, headline, description, link, ctaType: cta_type,
    pageId, igUserId,
    name: adName,
    status: status || "ACTIVE",
  });
  return { adId, creativeId, adSetId: entity_id };
}

// ── Creative memory ──────────────────────────────────────────────────────────
// One generated_ads row per creative Blot adds to a live ad set, keyed by the Meta ad
// id it became. That id is the join every downstream read already uses:
//   - the analyzer's creative genome (live ad → angle / hook / image)
//   - per-ad trajectory, which can say WHICH idea is fatiguing, not just which ad
// The angle/hook come from propose_creative (Blot names them when it commits), so the
// record carries strategy, not just pixels. Everything but meta_ad_id rides in metadata
// JSONB. ⚠️ There is no `angle` column in the live database, so readers must not select
// one: PostgREST fails the WHOLE query on an unknown column.

async function recordRefreshCreative({ supabase, userId, result, actionParams, parentMetaCampaignId }) {
  const p = actionParams || {};
  const isCarousel = p.media_type === "carousel" && Array.isArray(p.cards);
  const imageUrl = isCarousel ? p.cards[0]?.image_url || null : p.image_url || p.thumbnail_url || null;

  await supabase.from("generated_ads").insert({
    user_id: userId,
    meta_ad_id: result.adId,
    image_url: imageUrl,
    status: "exported",
    // Not a prompt-generated record — the image was chosen in chat, so the "prompt"
    // that matters is the strategic direction Blot committed to.
    original_prompt: p.hook || p.angle || p.headline || "Creative refresh",
    title: p.headline || p.entity_name || "Creative refresh",
    metadata: {
      source: "creative_refresh",
      media_type: p.media_type || "image",
      angle: p.angle || null,
      hook: p.hook || null,
      headline: p.headline || null,
      message: p.message || null,
      description: p.description || null,
      cta_type: p.cta_type || null,
      link: p.link || null,
      meta_adset_id: result.adSetId || null,
      meta_creative_id: result.creativeId || null,
      meta_campaign_id: parentMetaCampaignId || null,
      reason: p.reason || null,
      ...(isCarousel && { card_count: p.cards.length }),
      ...(p.media_type === "video" && p.video_url && { video_url: p.video_url }),
    },
  });
}

// ── Account spend cap ────────────────────────────────────────────────────────

async function executeSetSpendCap({ accessToken, adAccountId, actionParams }) {
  const { new_cap_cents, remove_cap } = actionParams;
  if (!remove_cap && (!Number.isInteger(new_cap_cents) || new_cap_cents <= 0)) {
    throw new Error("new_cap_cents must be a positive integer, or remove_cap must be true");
  }

  // Capture the current limit first so we can roll back if Meta stores the wrong amount.
  const before = await getAdAccountSpendingStatus(accessToken, adAccountId);

  await setAccountSpendCap(accessToken, adAccountId, remove_cap ? null : new_cap_cents);
  const after = await getAdAccountSpendingStatus(accessToken, adAccountId);

  // Money-critical safety check. spend_cap READS in cents, so compare the stored value to what
  // we intended. If Meta stored something else (a unit surprise, rounding, a min-cap bump),
  // restore the previous limit and fail loudly — never leave a wrong money cap in place.
  if (!remove_cap) {
    const stored = after.spendCap;
    const tolerance = Math.max(100, Math.round(new_cap_cents * 0.01)); // 1% or 1 dollar
    if (stored == null || Math.abs(stored - new_cap_cents) > tolerance) {
      await setAccountSpendCap(accessToken, adAccountId, before.spendCap);
      throw new Error(
        `Safety check failed: you asked for $${Math.round(new_cap_cents / 100)} but Meta stored ` +
        `$${stored == null ? "no limit" : Math.round(stored / 100)}. I reverted it to the previous ` +
        "limit, so nothing changed. Try again, or set it directly in Meta Ads Manager."
      );
    }
  }

  return {
    spend_cap_cents: remove_cap ? null : after.spendCap,
    removed: !!remove_cap,
    can_deliver: after.canDeliver,
  };
}

// ── Scale ──────────────────────────────────────────────────────────────────

async function executeScale({
  supabase, userId, accessToken,
  entity_type, entity_id, actionParams, parentMetaCampaignId,
}) {
  const { new_budget_cents, baseline_cpa_cents, baseline_source, previous_budget_cents, plan_id } = actionParams;
  if (!Number.isInteger(new_budget_cents) || new_budget_cents <= 0) {
    throw new Error("new_budget_cents must be a positive integer");
  }

  // Determine if budget is daily or lifetime. Default: daily (90% case).
  // For lifetime campaigns, the AI should include budget_period in params.
  const isLifetime = actionParams.budget_period === "lifetime";

  if (entity_type === "campaign") {
    const update = isLifetime
      ? { lifetimeBudget: new_budget_cents }
      : { dailyBudget: new_budget_cents };
    await updateCampaign(accessToken, entity_id, update);
  } else if (entity_type === "adset") {
    const update = isLifetime
      ? { lifetimeBudget: new_budget_cents }
      : { dailyBudget: new_budget_cents };
    await updateAdSet(accessToken, entity_id, update);
  } else {
    throw new Error(`Cannot scale budget on entity_type=${entity_type}`);
  }

  // Persist scaling_history + mirror plan budget
  if (plan_id) {
    await appendScalingHistoryAndSyncPlan(supabase, userId, plan_id, {
      entity_type, entity_id,
      baseline_cpa_cents: baseline_cpa_cents || null,
      baseline_source: baseline_source || "unavailable",
      previous_budget_cents: previous_budget_cents || null,
      new_budget_cents,
    });
  }

  return {
    entity_id,
    new_budget_cents,
    baseline_cpa_cents: baseline_cpa_cents || null,
  };
}

async function appendScalingHistoryAndSyncPlan(supabase, userId, planId, entry) {
  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!plan) return;

  const planData = plan.plan_data || {};
  const history = Array.isArray(planData.scaling_history) ? planData.scaling_history : [];
  history.push({
    scaled_at: new Date().toISOString(),
    entity_type: entry.entity_type,
    entity_id: entry.entity_id,
    baseline_cpa_cents: entry.baseline_cpa_cents,
    baseline_source: entry.baseline_source,
    previous_budget_cents: entry.previous_budget_cents,
    new_budget_cents: entry.new_budget_cents,
    reverted_at: null,
  });

  const updatedPlanData = {
    ...planData,
    scaling_history: history,
  };

  if (entry.entity_type === "adset") {
    syncAdSetBudget(updatedPlanData, entry.entity_id, entry.new_budget_cents);
  } else if (entry.entity_type === "campaign") {
    // CBO: budget lives on the campaign entry. Match by campaign_role order
    // or by meta_campaign_id, which the push route persists on the plan.
    syncCampaignBudget(updatedPlanData, entry.entity_id, entry.new_budget_cents);
  }

  await supabase
    .from("campaign_plans")
    .update({ plan_data: updatedPlanData })
    .eq("id", planId);
}

// budget→plan_data mirroring lives in @/lib/ads/plan/planBudgetSync (shared with
// the external budget-drift reconcile so both write to the same slot).

// ── Revert ─────────────────────────────────────────────────────────────────

async function executeRevert({
  supabase, userId, accessToken,
  entity_type, entity_id, actionParams, parentMetaCampaignId,
}) {
  const { plan_id, scaling_history_index, new_budget_cents, previous_budget_cents } = actionParams;
  if (!plan_id) throw new Error("revert requires plan_id in params");
  if (!Number.isInteger(scaling_history_index)) throw new Error("revert requires scaling_history_index");

  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("plan_data")
    .eq("id", plan_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (!plan) throw new Error("plan not found");

  const planData = plan.plan_data || {};
  const history = Array.isArray(planData.scaling_history) ? [...planData.scaling_history] : [];
  const entry = history[scaling_history_index];
  if (!entry || entry.entity_id !== entity_id) {
    throw new Error("scaling_history entry does not match");
  }
  if (entry.reverted_at) {
    throw new Error("scaling_history entry already reverted");
  }

  // Do the Meta mutation (scale back to previous budget)
  const targetBudget = new_budget_cents || previous_budget_cents || entry.previous_budget_cents;
  if (!Number.isInteger(targetBudget) || targetBudget <= 0) {
    throw new Error("previous_budget_cents must be a positive integer");
  }
  const isLifetime = actionParams.budget_period === "lifetime";
  const update = isLifetime ? { lifetimeBudget: targetBudget } : { dailyBudget: targetBudget };
  if (entity_type === "campaign") {
    await updateCampaign(accessToken, entity_id, update);
  } else if (entity_type === "adset") {
    await updateAdSet(accessToken, entity_id, update);
  } else {
    throw new Error(`Cannot revert budget on entity_type=${entity_type}`);
  }

  // Mark the history entry as reverted + sync plan budget
  entry.reverted_at = new Date().toISOString();
  history[scaling_history_index] = entry;

  const updatedPlanData = { ...planData, scaling_history: history };
  if (entity_type === "adset") {
    syncAdSetBudget(updatedPlanData, entity_id, targetBudget);
  } else if (entity_type === "campaign") {
    syncCampaignBudget(updatedPlanData, entity_id, targetBudget);
  }

  await supabase
    .from("campaign_plans")
    .update({ plan_data: updatedPlanData })
    .eq("id", plan_id);

  return {
    entity_id,
    new_budget_cents: targetBudget,
    reverted_history_index: scaling_history_index,
  };
}

// ── Duplicate ──────────────────────────────────────────────────────────────

async function executeDuplicate({
  supabase, userId, accessToken, adAccountId,
  entity_id, actionParams, sourceCampaignRow,
}) {
  const { new_name } = actionParams;
  if (!new_name || typeof new_name !== "string") {
    throw new Error("new_name required for duplicate");
  }

  // 1. Meta copy. Prefer deep-copy (creatives carry over). Meta rejects
  // deep-copy in two known cases we can recover from by falling back to
  // structure-only (deep_copy: false):
  //   1885183 — creatives made by a dev-mode app. Clears when app goes Live.
  //   1885194 — copy too large (>3 ads in a sync call). Permanent Meta cap.
  // In both cases the user regenerates creatives in the drafted plan.
  let copy;
  let deepCopyFailed = false;
  let deepCopyFailedReason = null;
  try {
    copy = await copyCampaign(accessToken, entity_id, {
      deepCopy: true,
      renameSuffix: ` — ${new_name}`,
      statusOption: "PAUSED",
    });
  } catch (err) {
    // Meta client (services/integrations/meta/oauth.js) throws errors with
    // .code and .subcode properties set from the Meta response payload.
    const subcode = err?.subcode ?? null;
    const msg = err?.message || String(err);
    const isDevModeCreativeError = subcode === 1885183
      || /development mode/i.test(msg)
      || /must be in public/i.test(msg);
    const isTooManyAdsError = subcode === 1885194
      || /too large/i.test(msg)
      || /fewer than 3/i.test(msg);
    if (!isDevModeCreativeError && !isTooManyAdsError) throw err;
    deepCopyFailed = true;
    deepCopyFailedReason = isDevModeCreativeError ? "dev_mode" : "too_many_ads";
    copy = await copyCampaign(accessToken, entity_id, {
      deepCopy: false,
      renameSuffix: ` — ${new_name}`,
      statusOption: "PAUSED",
    });
  }
  const newMetaCampaignId = copy.copiedCampaignId;
  if (!newMetaCampaignId) {
    throw new Error("Meta returned no copied_campaign_id");
  }

  // 2. Insert new campaigns row with status='planning'
  const { data: newCampaignRow } = await supabase
    .from("campaigns")
    .insert({
      user_id: userId,
      name: new_name,
      status: "planning",
      source: "blot",
      meta_campaign_id: newMetaCampaignId,
      product_id: sourceCampaignRow?.product_id || null,
      campaign_role: "combined",
    })
    .select("id")
    .single();

  // 3. Clone source plan_data into a new campaign_plans row with status='draft'
  let newPlanId = null;
  let planCloneNote = null;
  const { data: sourcePlans } = await supabase
    .from("campaign_plans")
    .select("plan_data, conversation_id")
    .eq("user_id", userId)
    .eq("campaign_entity_id", sourceCampaignRow?.id || null)
    .order("created_at", { ascending: false })
    .limit(1);

  const sourcePlan = sourcePlans && sourcePlans[0];
  if (sourcePlan && newCampaignRow) {
    const clonedPlanData = cloneSourcePlanDataForDuplicate(sourcePlan.plan_data, new_name);
    const { data: inserted } = await supabase
      .from("campaign_plans")
      .insert({
        user_id: userId,
        status: "draft",
        plan_data: clonedPlanData,
        campaign_entity_id: newCampaignRow.id,
        campaign_entity_ids: [{ id: newCampaignRow.id, role: "combined" }],
        audit_log: [{
          timestamp: new Date().toISOString(),
          action: "duplicated_from",
          source_campaign_id: sourceCampaignRow?.id || null,
          by: "blot",
        }],
      })
      .select("id")
      .single();
    newPlanId = inserted?.id || null;
  } else if (newCampaignRow) {
    // Source campaign had no Blot plan (e.g., imported from Meta without going
    // through intake). The duplicate exists on Meta but won't have a Blot plan
    // to strategize against. The UI response surfaces this so the user knows
    // to run intake for it.
    planCloneNote = "source_had_no_plan";
  }

  return {
    result: {
      new_meta_campaign_id: newMetaCampaignId,
      new_campaign_entity_id: newCampaignRow?.id || null,
      ad_object_ids: copy.adObjectIds || [],
      plan_clone_note: planCloneNote,
      deep_copy_fallback: deepCopyFailed || false,
      deep_copy_fallback_reason: deepCopyFailedReason,
    },
    newPlanId,
  };
}

function cloneSourcePlanDataForDuplicate(sourcePlanData, newName) {
  const clone = JSON.parse(JSON.stringify(sourcePlanData || {}));
  // Clear scaling history + audit-trail-ish fields that shouldn't carry over
  clone.scaling_history = [];
  clone.audit_log = [];
  clone.campaign_name = newName;
  // Remove launch timestamps + meta IDs that only applied to the source
  delete clone.launch_date;
  delete clone.launched_at;
  delete clone.pushed_at;
  const campaigns = clone.campaigns || [];
  for (const c of campaigns) {
    delete c.meta_campaign_id;
    const ads = c.ad_sets || [];
    for (const a of ads) {
      delete a.meta_adset_id;
    }
  }
  const flatAdSets = clone.ad_sets || [];
  for (const a of flatAdSets) {
    delete a.meta_adset_id;
  }
  return clone;
}
