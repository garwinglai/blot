/**
 * Per-user pipeline for the daily cron job.
 * Pipeline: refresh token → sync metrics → sync campaigns → analyze each campaign
 * (the one analysis brain) → notify → plan lifecycle.
 *
 * The analysis itself is analyzeCampaign — the SAME brain the Report tab and chat
 * use (gatherFacts → reason → guard → persist). Cron just runs it on a schedule
 * per campaign and turns the persisted findings/actions into notifications. Metrics
 * ingestion + plan lifecycle (phase transitions, learning sync, learnings) stay
 * here because they're orthogonal to the analysis surface.
 */

import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { syncMetaMetrics, resolveSyncWindow } from "@/services/analysis/syncMetrics";
import { syncShopifyOrders } from "@/services/analysis/syncShopify";
import {
  upsertCoreMetrics, upsertBreakdowns, upsertFunnelMetrics, upsertShopifyOrders,
} from "@/services/analysis/upsertRows";
import { fetchCampaignData } from "@/services/analysis/fetchCampaignData";
import { analyzeCampaign } from "@/services/analysis/onDemand/analyzeCampaign";
import { createNotifications } from "@/services/analysis/createNotifications";
import { detectPhaseTransition } from "@/lib/ads/business/detectPhaseTransition";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { getAdSets } from "@/services/meta/adsets";
import { writeProductLearnings } from "@/services/analysis/writeProductLearnings";
import { syncMetaCampaignsToDb } from "@/services/meta/campaigns";
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { synthesizeOverview } from "@/services/overview/synthesize";

export async function processUserPipeline(adminClient, integration) {
  const userId = integration.user_id;

  // Refresh token if expiring soon
  const { refreshStatus } = await refreshMetaTokenIfNeeded(adminClient, integration);

  if (refreshStatus === "expired" || refreshStatus === "failed") {
    console.warn(`[cron] Token ${refreshStatus} for user ${userId}, skipping`);

    // Dedup: skip if unread token expiry notification already exists
    const { data: existingExpiry } = await adminClient
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("title", "Meta connection expired")
      .limit(1);
    if (existingExpiry?.length) return;

    const expiryBody = "Your Meta access has expired and campaigns are no longer syncing. Reconnect in Settings to resume, or chat with Blot for help.";
    const { error: notifErr } = await adminClient.from("notifications").insert({
      user_id: userId,
      title: "Meta connection expired",
      body: expiryBody,
      type: "diagnosis",
      is_critical: true,
    });
    if (notifErr) console.error(`[cron] Failed to create expiry notification:`, notifErr.message);
    maybeSendAlert(adminClient, userId, "account_issues", {
      title: "Meta connection expired",
      body: expiryBody,
    });
    return;
  }

  // Resolve the sync window from the last date already synced — first run
  // backfills 30 days; a normal run re-pulls from the last synced day so a
  // missed/failed run fills the gap instead of leaving a permanent hole.
  const { data: latest } = await adminClient
    .from("campaign_metrics_daily")
    .select("date")
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  const window = resolveSyncWindow(latest?.date || null);

  // Fetch & upsert Meta metrics
  const { coreRows, breakdownRows, funnelRows } = await syncMetaMetrics(
    integration.access_token, integration.ad_account_id, userId, window
  );
  await upsertCoreMetrics(adminClient, coreRows);
  await upsertBreakdowns(adminClient, breakdownRows);
  await upsertFunnelMetrics(adminClient, funnelRows);

  // Fetch & upsert Shopify orders if connected
  const { data: shopifyInt } = await adminClient
    .from("user_integrations").select("access_token, metadata")
    .eq("user_id", userId).eq("platform", "shopify").eq("is_active", true).maybeSingle();

  if (shopifyInt?.metadata?.shop) {
    const shopifyRow = await syncShopifyOrders(shopifyInt.metadata.shop, shopifyInt.access_token);
    await upsertShopifyOrders(adminClient, userId, shopifyRow);
  }

  const campaignIds = [...new Set(coreRows.filter((r) => r.campaign_id).map((r) => r.campaign_id))];

  // Import unrecognized Meta campaigns and sync statuses
  try {
    const { statusChanges } = await syncMetaCampaignsToDb(
      adminClient, userId, integration.access_token, integration.ad_account_id
    );

    // Notify on status changes detected from Meta. Title is the HEADLINE (the
    // event); the campaign name rides in metadata so the bell renders it as a
    // subtitle, consistent with every other notification.
    for (const change of statusChanges) {
      const title = change.newStatus === "paused"
        ? "Campaign paused on Meta"
        : change.newStatus === "live"
          ? "Campaign resumed on Meta"
          : `Campaign status changed to ${change.newStatus}`;

      await adminClient.from("notifications").insert({
        user_id: userId,
        campaign_id: change.campaignId,
        title,
        body: `Campaign was ${change.oldStatus}, now ${change.newStatus} on Meta.`,
        type: "diagnosis",
        metadata: { campaign_name: change.name },
      });
    }
  } catch (err) {
    console.warn(`[cron] Campaign sync failed for user ${userId}:`, err.message);
  }

  for (const campaignId of campaignIds) {
    // The one analysis brain — same path the Report tab + chat use. It writes the
    // health row, diagnoses, and lifecycle actions; we read those back to notify.
    try {
      await analyzeCampaign({
        adminClient,
        userId,
        accessToken: integration.access_token,
        metaCampaignId: campaignId,
      });
    } catch (err) {
      console.error(`[cron] analyze failed for campaign ${campaignId}:`, err.message);
      continue;
    }

    const [{ data: pendingDiagnoses }, { data: pendingActions }] = await Promise.all([
      adminClient.from("diagnosis_results")
        .select("id, title, prescription, action_id")
        .eq("user_id", userId).eq("campaign_id", campaignId).eq("status", "pending"),
      adminClient.from("lifecycle_actions")
        .select("id, action_type, severity, reasoning, entity_type, entity_id, signal_data")
        .eq("user_id", userId).eq("campaign_id", campaignId).eq("status", "pending"),
    ]);

    await createNotifications(adminClient, userId, campaignId, pendingDiagnoses || [], pendingActions || []);

    // ── Plan lifecycle (orthogonal to analysis) ───────────────────────
    const data = await fetchCampaignData(adminClient, userId, campaignId);
    const campaignRow = data.coreMetrics.find((r) => r.entity_type === "campaign");
    const weeklyConversions = data.coreMetrics
      .filter((r) => r.entity_type === "campaign")
      .reduce((sum, r) => sum + (r.conversions || 0), 0);
    const hasScaleAction = (pendingActions || []).some((a) => a.action_type === "scale_budget");

    const { data: linkedPlan } = await adminClient
      .from("campaign_plans")
      .select("id, current_phase, version, plan_data")
      .eq("user_id", userId)
      .eq("campaign_id", campaignId)
      .maybeSingle();

    if (linkedPlan) {
      // Sync learning phase status from Meta adsets to plan
      try {
        const adsets = await getAdSets(integration.access_token, campaignId, { includeInsights: false });
        const overallLearningStatus = adsets.find((a) => a.learningStatus === "LEARNING")
          ? "LEARNING"
          : adsets.some((a) => a.learningStatus === "LEARNING_LIMITED") ? "LEARNING_LIMITED"
          : adsets.length > 0 ? (adsets[0].learningStatus || null) : null;
        const existingStatus = linkedPlan.plan_data?._learningStatus;
        if (overallLearningStatus !== existingStatus) {
          const updatedPlanData = { ...linkedPlan.plan_data, _learningStatus: overallLearningStatus };
          await adminClient.from("campaign_plans").update({ plan_data: updatedPlanData }).eq("id", linkedPlan.id);
          linkedPlan.plan_data = updatedPlanData;
        }
      } catch (err) {
        console.warn(`[cron] Failed to sync learning status for campaign ${campaignId}:`, err.message);
      }

      const newPhase = detectPhaseTransition(
        { weeklyConversions, deliveryStatus: campaignRow?.effective_status, hasScaleAction },
        linkedPlan.current_phase,
      );

      if (newPhase) {
        const newVersion = (linkedPlan.version || 1) + 1;
        await adminClient
          .from("campaign_plans")
          .update({ current_phase: newPhase, version: newVersion })
          .eq("id", linkedPlan.id);

        await appendAuditEntry(adminClient, linkedPlan.id, {
          action: "version_bump",
          version: newVersion,
          trigger: `phase_transition:${linkedPlan.current_phase}_to_${newPhase}`,
          action_type: "blot_auto",
          meta_delivery_status: campaignRow?.effective_status || null,
          by: "blot",
          snapshot: buildStrategicSnapshot({ ...linkedPlan.plan_data, current_phase: newPhase }),
        });

        // Early-pause product learnings: capture what we learned even from failed campaigns
        if (newPhase === "paused" && linkedPlan.plan_data?.game_plan?.launch_date) {
          try {
            await writeProductLearnings(adminClient, { userId, plan: linkedPlan, trigger: "early_pause" });
          } catch (err) {
            console.warn(`[cron] Early-pause learnings failed for plan ${linkedPlan.id}:`, err.message);
          }
        }
      }

      // Stamp last_analyzed_at + pre-warm the editorial Overview synthesis cache so
      // the user's first morning load is instant. Content-hash gated — no LLM call
      // when nothing material changed. Wrapped so one bad plan can't break the loop.
      await adminClient
        .from("campaign_plans")
        .update({ last_analyzed_at: new Date().toISOString() })
        .eq("id", linkedPlan.id)
        .eq("analysis_state", "analyzed");

      try {
        const [{ data: freshPlan }, { data: latestHealth }] = await Promise.all([
          adminClient.from("campaign_plans").select("*").eq("id", linkedPlan.id).single(),
          adminClient.from("campaign_health_scores")
            .select("composite_health, break_even_signal, funnel_signal, trajectory_signal, benchmark_signal, segment_signal, creative_signal")
            .eq("user_id", userId).eq("campaign_id", campaignId)
            .order("computed_at", { ascending: false }).limit(1).maybeSingle(),
        ]);

        if (freshPlan && freshPlan.analysis_state === "analyzed") {
          await synthesizeOverview({
            supabase: adminClient,
            userId,
            campaignId,
            plan: freshPlan,
            health: { compositeHealth: latestHealth?.composite_health || "unknown", signals: latestHealth || {} },
            pendingActions: pendingActions || [],
          });
        }
      } catch (synthErr) {
        console.error(`[cron] Overview synthesis failed for campaign ${campaignId}:`, synthErr.message);
      }
    }
  }
}
