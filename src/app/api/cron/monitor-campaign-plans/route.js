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
import { deriveWatchConditions, evaluateWatchTriggers } from "@/lib/ads/plan/watchConditions";
import { buildMonitorSnapshot, readPlanWatchInput } from "@/services/analysis/monitor/buildMonitorSnapshot";
import { notifyWatchTrips } from "@/services/analysis/monitor/notifyWatchTrips";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const now = new Date();
  const errors = [];
  let processed = 0;
  let tripped = 0;
  let notified = 0;

  // Live Blot-built plans: pushed (launched) + linked to a Meta campaign.
  const { data: plans, error: plansErr } = await adminClient
    .from("campaign_plans")
    .select("id, user_id, campaign_id, campaign_entity_id, plan_data")
    .eq("status", "pushed")
    .not("campaign_id", "is", null);
  if (plansErr) {
    console.error("[monitor] plan fetch failed:", plansErr.message);
    return NextResponse.json({ ok: false, error: plansErr.message }, { status: 500 });
  }

  // Batch-fetch the campaign rows (status / went_live_at / name) in one query.
  const entityIds = [...new Set((plans || []).map((p) => p.campaign_entity_id).filter(Boolean))];
  let campaignsById = {};
  if (entityIds.length) {
    const { data: camps } = await adminClient
      .from("campaigns")
      .select("id, name, status, went_live_at")
      .in("id", entityIds);
    campaignsById = Object.fromEntries((camps || []).map((c) => [c.id, c]));
  }

  for (const plan of plans || []) {
    try {
      const campaign = campaignsById[plan.campaign_entity_id] || null;
      // Skip a campaign we KNOW isn't live (paused / ended / never went live). When
      // there's no linked campaign row, monitor anyway — the dormant trigger covers
      // a stopped one.
      if (campaign && campaign.status && campaign.status !== "live") continue;

      const input = readPlanWatchInput(plan.plan_data);
      if (!input.objective) continue;
      const conditions = deriveWatchConditions(input);
      if (!conditions.some((c) => c.trigger)) continue; // nothing monitorable

      const snapshot = await buildMonitorSnapshot(adminClient, {
        userId: plan.user_id,
        campaignId: plan.campaign_id,
        objective: input.objective,
        learningStatus: plan.plan_data?._learningStatus || null,
        wentLiveAt: campaign?.went_live_at || null,
        now,
      });
      if (!snapshot) continue; // no synced metrics yet
      processed++;

      const trips = evaluateWatchTriggers(conditions, snapshot);
      if (trips.length === 0) continue;
      tripped += trips.length;

      const res = await notifyWatchTrips(adminClient, {
        userId: plan.user_id,
        planId: plan.id,
        campaignId: plan.campaign_id,
        campaignName: campaign?.name || null,
        trips,
      });
      notified += res.created || 0;
    } catch (err) {
      console.error(`[monitor] plan ${plan.id} failed:`, err.message);
      errors.push({ planId: plan.id, error: err.message });
    }
  }

  console.log(`[monitor] swept ${processed} live plans, ${tripped} conditions tripped, ${notified} notifications sent, ${errors.length} errors`);
  return NextResponse.json({ ok: true, processed, tripped, notified, errors });
}
