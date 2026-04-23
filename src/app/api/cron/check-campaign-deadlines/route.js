/**
 * Daily cron — surfaces a notification + email 1 day before a campaign's
 * scheduled end_date. Blot includes a strategist recommendation based on the
 * plan's projected vs break-even economics; the full perf-aware review happens
 * when the user opens the campaign in chat (notifications are pointers only).
 *
 * Dedup: skips if an unread "{campaign} ends tomorrow" notification already exists.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { maybeSendAlert } from "@/services/email/campaignAlerts";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split("T")[0];

  const { data: plans, error } = await adminClient
    .from("campaign_plans")
    .select("id, user_id, conversation_id, plan_data, status")
    .eq("status", "pushed")
    .filter("plan_data->schedule->>end_date", "eq", tomorrow);

  if (error) {
    console.error("[cron] check-campaign-deadlines query failed:", error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const processed = [];
  for (const plan of plans || []) {
    try {
      await surfaceEndingSoon(adminClient, plan);
      processed.push(plan.id);
    } catch (err) {
      console.error(`[cron] ending-soon for plan ${plan.id}:`, err.message);
    }
  }

  return NextResponse.json({ ok: true, tomorrow, processed: processed.length });
}

async function surfaceEndingSoon(adminClient, plan) {
  const campaignName = plan.plan_data?.campaign_name || "Your campaign";
  const endDate = plan.plan_data?.schedule?.end_date;
  const title = `${campaignName} ends tomorrow`;

  const { data: existing } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", plan.user_id)
    .eq("title", title)
    .eq("is_read", false)
    .maybeSingle();

  if (existing) return;

  const recommendation = buildRecommendation(plan.plan_data);
  const body = `This campaign is scheduled to end on ${endDate}. ${recommendation}`;

  // conversation_id is the pointer the notification UI uses to open the chat
  // where the full live-performance review happens. campaign_id is left null —
  // the campaigns table has no plan_id link today, and the notification shell
  // doesn't require it for navigation.
  await adminClient.from("notifications").insert({
    user_id: plan.user_id,
    campaign_id: null,
    conversation_id: plan.conversation_id || null,
    title,
    body,
    type: "campaign_ending_soon",
    is_critical: false,
  });

  await maybeSendAlert(adminClient, plan.user_id, "action_recommendations", {
    title,
    body,
    campaignName,
  });
}

/**
 * Blot's strategist recommendation in the notification body. Based on the
 * plan's projected CPA vs break-even — a fast heuristic so the notification
 * carries Blot's opinion. The in-chat review (when user clicks through) is
 * where live Meta insights drive the full kill/scale/refresh decision.
 */
function buildRecommendation(planData) {
  const predictions = planData?.predictions || {};
  const projectedCpaCents =
    predictions.projectedConversions > 0
      ? Math.round(predictions.totalSpendCents / predictions.projectedConversions)
      : null;
  const breakEvenCents = predictions.breakEvenCpaCents || null;

  if (!projectedCpaCents || !breakEvenCents) {
    return "Open the campaign to review performance and decide whether to extend, refresh creatives, or let it end.";
  }

  if (projectedCpaCents <= breakEvenCents * 0.8) {
    return "Blot recommends extending — your CPA is pacing well under break-even. Open the campaign to confirm and set the new end date.";
  }
  if (projectedCpaCents >= breakEvenCents * 1.2) {
    return "Blot recommends letting this run out and iterating on creative or audience. Open the campaign to review the next test.";
  }
  return "Open the campaign to review performance and decide whether to extend or let it end.";
}
