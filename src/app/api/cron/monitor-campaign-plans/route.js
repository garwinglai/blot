/**
 * Daily read-only MONITOR (P8) — the tripwire that makes the living plan fire.
 *
 * For each live plan it derives the plan's watch conditions (deterministic, from
 * the plan's bar), builds a CHEAP snapshot from already-synced metrics (no Meta
 * call, no LLM), evaluates the triggers, and drops a POINTER notification when one
 * trips. It never acts on Meta and never runs the model — detection is
 * deterministic, the decision happens when the user opens Analyze, execution stays
 * human (HITL). Runs after sync-metrics so the snapshot reads fresh daily rows.
 *
 * Per-plan try/catch so one bad plan can't abort the sweep.
 */
import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { deriveWatchConditions, evaluateWatchTriggers, partitionConditions, daysUntilEnd } from "@/lib/ads/plan/watchConditions";
import { buildMonitorSnapshot, readPlanWatchInput, resolveMetaCampaignId } from "@/services/analysis/monitor/buildMonitorSnapshot";
import { notifyWatchTrips } from "@/services/analysis/monitor/notifyWatchTrips";
import { notifyStaleAnalysis } from "@/services/analysis/monitor/notifyStaleAnalysis";
import { pingHeartbeat, alertOps, isDegradedRun } from "@/services/analysis/monitor/monitorReliability";
import { checkSyncHealth } from "@/services/analysis/monitor/syncHealthCheck";
import { recordCronRun } from "@/services/cron/heartbeat";
import { isAuthorizedCron } from "@/lib/utils/cronAuth";

// Data older than this is skipped — the sweep never alarms on a campaign whose
// metrics stopped flowing (concluded / long-dead sync). Well past the 2-day
// dormant alarm, which has already notified once by the time we'd skip.
const STALE_SKIP_DAYS = 8;

// A live campaign not analyzed in this many days earns a "fresh read" nudge. Also
// the learning-window floor: we don't nudge a campaign that's been live less than
// this, since a read that early is premature. Any analysis resets the clock.
const STALE_ANALYSIS_DAYS = 7;

function daysBetween(now, iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.floor((now.getTime() - t) / 86400000);
}

export async function GET(request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startedAt = Date.now();
  const adminClient = createAdminClient();
  const now = new Date();
  const errors = [];
  let processed = 0;
  let tripped = 0;
  let notified = 0;
  let staleNudged = 0;
  let staleSkipped = 0;
  let ledgerStale = 0;
  let syncStale = false;

  try {
    // Systemic sync-health backstop: did the daily sync JOB stop running? Keyed on
    // the sync-metrics cron heartbeat (its last run_date), not on new ad data — an
    // idle account legitimately has old metric data while the pipeline is healthy.
    // A stale heartbeat means the cron itself stalled for EVERYONE (cron didn't
    // fire, broken deploy) — page the team. Runs before the per-plan sweep because
    // everything below trusts this data.
    const syncHealth = await checkSyncHealth(adminClient, { now, staleDays: 2 });
    if (syncHealth.stale) {
      syncStale = true;
      await alertOps(`metrics sync STALLED: sync-metrics last ran ${syncHealth.runAgeDays}d ago (${syncHealth.lastRunDate})`, { context: syncHealth });
    }

    // Launched Blot-built plans. NOTE: we do NOT filter on campaign_id — v5 pushed
    // plans leave it null and link via campaign_entity_id → campaigns.meta_campaign_id.
    // The Meta id is resolved per-plan below (resolveMetaCampaignId).
    const { data: plans, error: plansErr } = await adminClient
      .from("campaign_plans")
      .select("id, user_id, campaign_id, campaign_entity_id, plan_data, last_analyzed_at")
      .eq("status", "pushed");
    if (plansErr) throw new Error(`plan fetch failed: ${plansErr.message}`);

    // Batch-fetch the campaign rows (status / went_live_at / name / meta id) in one query.
    const entityIds = [...new Set((plans || []).map((p) => p.campaign_entity_id).filter(Boolean))];
    let campaignsById = {};
    if (entityIds.length) {
      const { data: camps } = await adminClient
        .from("campaigns")
        .select("id, name, status, went_live_at, meta_campaign_id")
        .in("id", entityIds);
      campaignsById = Object.fromEntries((camps || []).map((c) => [c.id, c]));
    }

    for (const plan of plans || []) {
      try {
        const campaign = campaignsById[plan.campaign_entity_id] || null;
        // Skip a campaign we KNOW isn't live (paused / ended / never went live).
        // With no linked campaign row, monitor anyway — the dormant trigger covers
        // a stopped one.
        if (campaign && campaign.status && campaign.status !== "live") continue;

        const metaCampaignId = resolveMetaCampaignId(plan, campaign);
        if (!metaCampaignId) continue; // never launched → nothing to monitor

        // Staleness nudge — a live campaign that hasn't had a fresh read in a while.
        // Runs BEFORE the objective gate so imported plans (which may lack a grounded
        // objective) still get nudged. Clock = last_analyzed_at, else went_live_at;
        // both null → skip. Guarded to a campaign live at least the learning window.
        if (campaign?.status === "live") {
          const lastRead = plan.last_analyzed_at || campaign.went_live_at || null;
          const daysSince = daysBetween(now, lastRead);
          const daysLive = daysBetween(now, campaign.went_live_at) ?? daysSince;
          if (daysSince != null && daysSince >= STALE_ANALYSIS_DAYS && (daysLive ?? 0) >= STALE_ANALYSIS_DAYS) {
            const nudge = await notifyStaleAnalysis(adminClient, {
              userId: plan.user_id,
              campaignId: metaCampaignId,
              campaignName: campaign.name || null,
              daysSince,
              now,
            });
            staleNudged += nudge.created || 0;
          }
        }

        const input = readPlanWatchInput(plan.plan_data);
        if (!input.objective) continue;
        const conditions = deriveWatchConditions(input);
        if (!conditions.some((c) => c.trigger)) continue; // nothing monitorable
        processed++;

        // PLAN-basis conditions (deadline) read the calendar, not metrics, so they
        // fire even for a campaign with no synced rows yet. METRIC-basis conditions
        // need a fresh snapshot.
        const { plan: planConditions, metric: metricConditions } = partitionConditions(conditions);
        const planTrips = evaluateWatchTriggers(planConditions, { days_until_end: daysUntilEnd(input.endDate, now) });

        let metricTrips = [];
        const snapshot = await buildMonitorSnapshot(adminClient, {
          userId: plan.user_id,
          campaignId: metaCampaignId,
          objective: input.objective,
          wentLiveAt: campaign?.went_live_at || null,
          now,
        });
        if (snapshot) {
          // Stale-data guard applies to METRIC trips only — a stale campaign can
          // still be approaching its deadline. Skip metrics that stopped flowing.
          if (snapshot.data_age_days != null && snapshot.data_age_days > STALE_SKIP_DAYS) {
            staleSkipped++;
          } else {
            // A ledger behind the funnel table can't answer "did it deliver?" — the
            // snapshot withholds days_since_delivery so dormant stands down. Count it
            // so a silent sync regression shows up in the run log instead of just
            // producing quieter alerts.
            if (snapshot.ledger_stale) ledgerStale++;
            metricTrips = evaluateWatchTriggers(metricConditions, snapshot);
          }
        }

        const trips = [...planTrips, ...metricTrips];
        if (trips.length === 0) continue;
        tripped += trips.length;

        const res = await notifyWatchTrips(adminClient, {
          userId: plan.user_id,
          planId: plan.id,
          campaignId: metaCampaignId,
          campaignName: campaign?.name || null,
          trips,
        });
        notified += res.created || 0;
      } catch (err) {
        console.error(`[monitor] plan ${plan.id} failed:`, err.message);
        errors.push({ planId: plan.id, error: err.message });
      }
    }
  } catch (err) {
    // Sweep-level failure (couldn't even enumerate work). Page the team AND ping
    // the heartbeat's /fail so the external monitor sees a bad run, not silence.
    console.error("[monitor] sweep failed:", err.message);
    await alertOps(`daily sweep FAILED: ${err.message}`);
    await pingHeartbeat({ ok: false, summary: { error: err.message } });
    await recordCronRun({ name: "monitor-campaign-plans", startedAt, ok: false, errors: [err.message] });
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }

  const summary = { processed, tripped, notified, staleNudged, staleSkipped, ledgerStale, syncStale, errors: errors.length };
  // A large share of per-plan failures is systemic — page the team.
  if (isDegradedRun({ processed, errorCount: errors.length })) {
    await alertOps(`daily sweep degraded: ${errors.length} of ${processed} plans errored`, { context: summary });
  }
  // Success ping — the dead-man's-switch. If this stops arriving, the external
  // monitor knows the sweep didn't run.
  await pingHeartbeat({ ok: true, summary });
  // Same signal, kept in our own DB too, so one query answers "are all the crons alive"
  // without depending on the external monitor being wired up.
  await recordCronRun({
    name: "monitor-campaign-plans",
    startedAt,
    processed,
    idle: processed === 0,
    errors,
    details: { tripped, notified, stale_nudged: staleNudged, ledger_stale: ledgerStale, sync_stale: syncStale },
  });

  console.log(`[monitor] swept ${processed} live plans, ${tripped} tripped, ${notified} sent, ${staleNudged} stale-nudged, ${staleSkipped} stale-skipped, ${ledgerStale} ledger-stale, ${errors.length} errors`);
  return NextResponse.json({ ok: true, ...summary, errors });
}
