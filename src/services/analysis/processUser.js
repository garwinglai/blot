/**
 * Per-user pipeline for the daily sync cron.
 *
 * Lean by design: refresh the Meta token, pull metrics into the ledger, sync
 * Shopify orders, and sync campaign status. The expensive per-campaign LLM
 * analysis was REMOVED — Blot analyzes on demand (the Report tab + chat run
 * analyzeCampaign, which backfills campaign_metrics_daily AND crystallizes
 * product_learnings itself, so the learning loop no longer needs the cron).
 *
 * This cron exists only to (1) keep the metrics ledger current so the on-demand
 * analyzer + the severe-condition monitor (monitor-campaign-plans) have data, and
 * (2) surface account-level breakage the user needs to know about (token expiry,
 * a campaign paused on Meta). Everything strategic lives in the analysis the user
 * opens.
 */

import { refreshMetaTokenIfNeeded } from "@/services/integrations/meta/refreshToken";
import { markIntegrationNeedsReconnect, getValidToken } from "@/services/integrations";
import { syncMetaMetrics, resolveSyncWindow } from "@/services/analysis/syncMetrics";
import { syncShopifyOrders } from "@/services/analysis/syncShopify";
import {
  upsertCoreMetrics, upsertBreakdowns, upsertFunnelMetrics, upsertShopifyOrders,
} from "@/services/analysis/upsertRows";
import { syncMetaCampaignsToDb } from "@/services/meta/campaigns";
import { measureActionOutcomes } from "@/services/analysis/measureActionOutcomes";
import { reconcilePlanBudgets } from "@/services/analysis/reconcilePlanBudgets";
import { maybeNudgeActivation } from "@/services/analysis/notifyActivation";
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { logEvent } from "@/lib/utils/eventLog";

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

  // Connection is healthy this run — clear any lingering "Meta connection
  // expired" notification from a prior failed/transient run. The notification
  // is created on failure but had no resolution path: system-user tokens self-
  // heal on the next successful call without a reconnect event, so a one-off
  // Meta blip left a false "disconnected" critical alert stuck in the bell.
  // Deleting (not just marking read) also resets the dedup so a genuine future
  // expiry can re-notify. Best-effort — never block the sync on it.
  const { error: clearErr } = await adminClient
    .from("notifications")
    .delete()
    .eq("user_id", userId)
    .eq("title", "Meta connection expired");
  if (clearErr) console.warn(`[cron] Failed to clear stale expiry notification:`, clearErr.message);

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

  // Fetch & upsert Meta metrics — this fills the ledger the on-demand analyzer and
  // the severe-condition monitor both read.
  const { coreRows, breakdownRows, funnelRows, dropped } = await syncMetaMetrics(
    integration.access_token, integration.ad_account_id, userId, window
  );
  const writes = {
    core: await upsertCoreMetrics(adminClient, coreRows),
    breakdowns: await upsertBreakdowns(adminClient, breakdownRows),
    funnel: await upsertFunnelMetrics(adminClient, funnelRows),
  };

  // A rejected metrics batch used to be invisible: the upsert logged to console and
  // returned void, the cron reported `ok, error_count: 0`, and the ledger's emptiness
  // then pinned resolveSyncWindow to first-run forever, re-pulling the same rejected
  // rows every day. Put it somewhere we actually look. Best-effort — a log failure
  // must not break the sync.
  const failed = Object.entries(writes).filter(([, w]) => w.error);
  if (failed.length || dropped.core || dropped.breakdowns) {
    await logEvent({
      level: failed.length ? "error" : "warn",
      source: "cron",
      eventType: "sync_metrics.write",
      message: failed.length
        ? `Metrics write failed for ${failed.map(([t]) => t).join(", ")}`
        : `Metrics write dropped ${dropped.core + dropped.breakdowns} unfilable rows`,
      context: {
        ad_account_id: integration.ad_account_id,
        first_run: window.firstRun ?? null,
        fetched: { core: coreRows.length, breakdowns: breakdownRows.length, funnel: funnelRows.length },
        written: { core: writes.core.written, breakdowns: writes.breakdowns.written, funnel: writes.funnel.written },
        dropped,
        errors: Object.fromEntries(failed.map(([t, w]) => [t, w.error])),
      },
      userId,
    });
  }

  // Now that the ledger is fresh, measure any past move that has settled — writes the
  // "did it work?" verdict onto its decision_log row. Best-effort: a failure here must
  // not stop the metrics sync it rides on.
  try {
    await measureActionOutcomes(adminClient, userId);
  } catch (err) {
    console.warn(`[cron] Outcome measurement failed for user ${userId}:`, err.message);
  }

  // Fetch & upsert Shopify orders if connected
  const { data: shopifyInt } = await adminClient
    .from("user_integrations").select("id, access_token, metadata")
    .eq("user_id", userId).eq("platform", "shopify").eq("is_active", true).maybeSingle();

  /**
   * ⚠️ `shop_domain`, NOT `shop`. Every writer of this row — the OAuth callback
   * and the client-credentials connect route — stores the domain under
   * `metadata.shop_domain`. This branch read `metadata.shop`, which nothing has
   * ever written, so the nightly Shopify order sync silently never ran for
   * anybody. `shop` is kept as a fallback in case an ancient row used it.
   */
  const shopifyShop = shopifyInt?.metadata?.shop_domain || shopifyInt?.metadata?.shop;

  if (shopifyShop) {
    try {
      // ⚠️ THE GATEWAY, NOT THE ROW: client-credentials tokens last 24 hours,
      // and this is a cron that runs long after anybody last connected.
      const { token: shopifyToken, error: shopifyTokenError } = await getValidToken(
        adminClient,
        userId,
        "shopify",
      );
      if (shopifyTokenError) throw Object.assign(new Error("shopify token unavailable"), { code: 401 });
      const shopifyRow = await syncShopifyOrders(shopifyShop, shopifyToken);
      await upsertShopifyOrders(adminClient, userId, shopifyRow);
    } catch (err) {
      // A revoked/uninstalled Shopify token only shows up as a 401 here. Flag it
      // so Settings surfaces Reconnect instead of Blot silently grading strategy
      // on stale store data.
      if (err.code === 401) await markIntegrationNeedsReconnect(adminClient, shopifyInt);
      else console.warn(`[cron] Shopify order sync failed for user ${userId}:`, err.message);
    }
  }

  // Import unrecognized Meta campaigns and sync statuses. A campaign that went
  // PAUSED on Meta is worth a notification (it stopped running, possibly a Meta
  // action). A resume or other transition is not a warning, so we don't ring the
  // bell for it — the user drives everything else from the campaign itself.
  try {
    const { statusChanges, budgets } = await syncMetaCampaignsToDb(
      adminClient, userId, integration.access_token, integration.ad_account_id
    );

    // Reconcile any budget changed directly in Ads Manager back into the plan, so
    // plan_data stays a faithful mirror of what's actually running.
    try {
      await reconcilePlanBudgets(adminClient, userId, budgets);
    } catch (err) {
      console.warn(`[cron] Budget reconcile failed for user ${userId}:`, err.message);
    }

    for (const change of statusChanges) {
      if (change.newStatus !== "paused") continue;
      await adminClient.from("notifications").insert({
        user_id: userId,
        campaign_id: change.campaignId,
        title: "Campaign paused on Meta",
        body: `Campaign was ${change.oldStatus}, now paused on Meta.`,
        type: "diagnosis",
        metadata: { campaign_name: change.name },
      });
    }
  } catch (err) {
    console.warn(`[cron] Campaign sync failed for user ${userId}:`, err.message);
  }

  // Activation nudge — campaigns are now synced fresh, so a user who connected Meta
  // but never engaged Blot can be pointed at their first analysis. Fire-once + best
  // effort: must not break the sync it rides on.
  try {
    await maybeNudgeActivation(adminClient, userId);
  } catch (err) {
    console.warn(`[cron] Activation nudge failed for user ${userId}:`, err.message);
  }
}
