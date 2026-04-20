/**
 * Per-user pipeline for the daily cron job.
 * Extracted from the cron route for clarity and testability.
 * Pipeline: fetch → transform → upsert → score → diagnose → lifecycle.
 */

import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { syncMetaMetrics } from "@/services/analysis/syncMetrics";
import { syncShopifyOrders } from "@/services/analysis/syncShopify";
import {
  upsertCoreMetrics, upsertBreakdowns, upsertFunnelMetrics,
  upsertShopifyOrders, upsertHealthScore, upsertDiagnoses,
} from "@/services/analysis/upsertRows";
import { fetchCampaignData } from "@/services/analysis/fetchCampaignData";
import { computeHealthScore } from "@/services/analysis/scoring";
import { buildDiagnosisMetrics } from "@/services/analysis/buildDiagnosisMetrics";
import { runDiagnosis } from "@/services/analysis/diagnosis";
import { evaluateAds } from "@/services/campaign/evaluateAds";
import { evaluateAdSets } from "@/services/campaign/evaluateAdSets";
import { evaluateBudget } from "@/services/campaign/budgetAdvisor";
import { buildCreativeBrief } from "@/services/campaign/refreshTrigger";
import { buildLifecycleActions } from "@/services/campaign/buildLifecycleActions";
import { upsertLifecycleResults } from "@/services/analysis/lifecycleUpsert";
import { createNotifications } from "@/services/analysis/createNotifications";
import { recordOutcome } from "@/services/analysis/recordOutcome";
import { detectPhaseTransition } from "@/lib/ads/business/detectPhaseTransition";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { getAdSets } from "@/services/meta/adsets";
import { evaluateCheckpoints } from "@/services/analysis/evaluateCheckpoints";
import { writeProductLearnings } from "@/services/analysis/writeProductLearnings";
import { syncMetaCampaignsToDb } from "@/services/meta/campaigns";
import { maybeSendAlert } from "@/services/email/campaignAlerts";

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

  // Check if first run (backfill)
  const { count } = await adminClient
    .from("campaign_metrics_daily")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId).limit(1);
  const isFirstRun = (count || 0) === 0;

  // Fetch & upsert Meta metrics
  const { coreRows, breakdownRows, funnelRows } = await syncMetaMetrics(
    integration.access_token, integration.ad_account_id, userId, isFirstRun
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

  // Build profile data
  const { data: bp } = await adminClient
    .from("business_profiles")
    .select("industry, profit_margin_percent, aov_cents_override")
    .eq("user_id", userId).maybeSingle();

  const margin = bp?.profit_margin_percent || 0;
  const aov = bp?.aov_cents_override || 0;
  const profileData = {
    breakEvenROAS: margin > 0 ? calculateBreakEvenROAS(margin) : 0,
    breakEvenCPA: margin > 0 && aov > 0 ? calculateBreakEvenCPA(aov, margin) : 0,
    nicheCategory: bp?.industry || "general",
  };

  // Score + diagnose + lifecycle per campaign
  const campaignIds = [...new Set(coreRows.filter((r) => r.campaign_id).map((r) => r.campaign_id))];

  // Import unrecognized Meta campaigns and sync statuses
  try {
    const { statusChanges } = await syncMetaCampaignsToDb(
      adminClient, userId, integration.access_token, integration.ad_account_id
    );

    // Notify on status changes detected from Meta
    for (const change of statusChanges) {
      const title = change.newStatus === "paused"
        ? `${change.name} paused on Meta`
        : change.newStatus === "live"
          ? `${change.name} resumed on Meta`
          : `${change.name} status changed to ${change.newStatus}`;

      await adminClient.from("notifications").insert({
        user_id: userId,
        campaign_id: change.campaignId,
        title,
        body: `Campaign was ${change.oldStatus}, now ${change.newStatus} on Meta.`,
        type: "diagnosis",
      });
    }
  } catch (err) {
    console.warn(`[cron] Campaign sync failed for user ${userId}:`, err.message);
  }

  for (const campaignId of campaignIds) {
    const data = await fetchCampaignData(adminClient, userId, campaignId);
    const healthScore = computeHealthScore(data, profileData);
    await upsertHealthScore(adminClient, userId, campaignId, healthScore);

    const metrics = buildDiagnosisMetrics(data, profileData);
    const diagnoses = runDiagnosis(healthScore, metrics, profileData);
    await upsertDiagnoses(adminClient, userId, campaignId, diagnoses);

    // Lifecycle evaluation (Round 3)
    const adRows = data.coreMetrics.filter((r) => r.entity_type === "ad");
    const adSetRows = data.coreMetrics.filter((r) => r.entity_type === "adset");
    const campaignRow = data.coreMetrics.find((r) => r.entity_type === "campaign");

    const adEvals = evaluateAds({ ads: enrichWithDays(adRows) });
    const adSetEvals = evaluateAdSets({ adSets: enrichWithDays(adSetRows), profileData });
    const budgetEval = evaluateBudget({
      campaign: { id: campaignId, daily_budget_cents: campaignRow?.spend_cents },
      healthScore, metrics: { roas: campaignRow?.roas, days_running: countDays(data.coreMetrics), cpa_cents: campaignRow?.cpc_cents },
      profileData,
    });
    const refreshBrief = buildCreativeBrief({ diagnoses });
    const actions = buildLifecycleActions({ adEvals, adSetEvals, budgetEval: { ...budgetEval, campaignId }, refreshBrief });

    const insertedActions = await upsertLifecycleResults(adminClient, userId, campaignId, { adEvals, adSetEvals, actions });

    // Phase transition detection
    const weeklyConversions = data.coreMetrics
      .filter((r) => r.entity_type === "campaign")
      .reduce((sum, r) => sum + (r.conversions || 0), 0);
    const hasScaleAction = actions.some((a) => a.actionType === "scale_budget");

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
        const learningAdset = adsets.find(a => a.learningStatus === "LEARNING");
        const overallLearningStatus = learningAdset ? "LEARNING"
          : adsets.some(a => a.learningStatus === "LEARNING_LIMITED") ? "LEARNING_LIMITED"
          : adsets.length > 0 ? (adsets[0].learningStatus || null) : null;
        const existingStatus = linkedPlan.plan_data?._learningStatus;
        if (overallLearningStatus !== existingStatus) {
          const updatedPlanData = { ...linkedPlan.plan_data, _learningStatus: overallLearningStatus };
          await adminClient
            .from("campaign_plans")
            .update({ plan_data: updatedPlanData })
            .eq("id", linkedPlan.id);
          linkedPlan.plan_data = updatedPlanData;
        }
      } catch (err) {
        console.warn(`[cron] Failed to sync learning status for campaign ${campaignId}:`, err.message);
      }

      const newPhase = detectPhaseTransition(
        { weeklyConversions, deliveryStatus: campaignRow?.delivery_status, hasScaleAction },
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
          meta_delivery_status: campaignRow?.delivery_status || null,
          by: "blot",
          snapshot: buildStrategicSnapshot({ ...linkedPlan.plan_data, current_phase: newPhase }),
        });

        // Early-pause product learnings: capture what we learned even from failed campaigns
        if (newPhase === "paused" && linkedPlan.plan_data?.game_plan?.launch_date) {
          try {
            await writeProductLearnings(adminClient, {
              userId,
              plan: linkedPlan,
              trigger: "early_pause",
            });
          } catch (err) {
            console.warn(`[cron] Early-pause learnings failed for plan ${linkedPlan.id}:`, err.message);
          }
        }
      }
    }

    // Create notifications for new diagnoses and actions (pass inserted actions with DB IDs)
    await createNotifications(adminClient, userId, campaignId, diagnoses, insertedActions);
  }

  // Checkpoint evaluation runs on EVERY cycle, regardless of whether Meta
  // returned delivery data this pass. The function self-filters to pushed
  // plans and each watcher inside gates on its own data availability. The
  // prior campaignIds.length > 0 gate blocked Phase 4E revert + proactive
  // scale watchers on paused campaigns — exactly when they matter most.
  try {
    await evaluateCheckpoints(adminClient, userId, campaignIds);
  } catch (err) {
    console.error(`[cron] Checkpoint evaluation failed for user ${userId}:`, err.message);
  }

  // Record outcomes for actions executed 72+ hours ago
  await recordOutcome(adminClient, userId);
}

function enrichWithDays(rows) {
  const byId = {};
  for (const r of rows) {
    if (!byId[r.entity_id]) byId[r.entity_id] = { ...r, days_running: 0, _dates: new Set() };
    byId[r.entity_id]._dates.add(r.date);
  }
  return Object.values(byId).map((r) => ({ ...r, days_running: r._dates.size, _dates: undefined }));
}

function countDays(rows) {
  const dates = new Set(rows.map((r) => r.date));
  return dates.size;
}
