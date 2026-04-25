/**
 * Create notification rows for new pending diagnoses and lifecycle actions.
 * Called by the daily cron after diagnosis + lifecycle actions are created.
 * Deduplicates: only creates if no existing unread notification for same campaign + rule.
 */

import { maybeSendAlert } from "@/services/email/campaignAlerts";

export async function createNotifications(adminClient, userId, campaignId, diagnoses, actions) {
  const rows = [];

  for (const d of diagnoses) {
    rows.push({
      user_id: userId,
      campaign_id: campaignId,
      diagnosis_id: d.id || null,
      title: d.title,
      body: d.prescription || "",
      type: "diagnosis",
    });
  }

  for (const a of actions) {
    rows.push({
      user_id: userId,
      campaign_id: campaignId,
      action_id: a.id || null,
      title: formatActionTitle(a.action_type),
      body: a.reasoning ? `Blot recommends this based on your campaign data. ${a.reasoning}` : "",
      type: "action",
    });
  }

  if (rows.length === 0) return;

  // Deduplicate: check existing unread notifications for this campaign
  const { data: existing } = await adminClient
    .from("notifications")
    .select("title, campaign_id, action_id")
    .eq("user_id", userId).eq("campaign_id", campaignId).eq("is_read", false);

  const existingKeys = new Set((existing || []).map((n) => `${n.campaign_id}:${n.title}:${n.action_id || ""}`));
  const newRows = rows.filter((r) => !existingKeys.has(`${r.campaign_id}:${r.title}:${r.action_id || ""}`));

  if (newRows.length > 0) {
    await adminClient.from("notifications").insert(newRows);

    // Fetch campaign name for email context
    const { data: campaign } = await adminClient
      .from("campaigns")
      .select("name")
      .eq("id", campaignId)
      .maybeSingle();
    const campaignName = campaign?.name || null;

    // Send email alerts (fire-and-forget, parallel)
    const emailPromises = newRows.map((row) => {
      const category = row.type === "action" ? "action_recommendations" : "performance_alerts";
      return maybeSendAlert(adminClient, userId, category, {
        title: row.title,
        body: row.body,
        campaignName,
      });
    });
    Promise.allSettled(emailPromises);
  }
}

function formatActionTitle(actionType) {
  const labels = {
    kill_ad: "Pause underperforming ad",
    kill_adset: "Pause underperforming ad set",
    promote_winner: "Promote winning creative",
    scale_budget: "Increase budget",
    reduce_budget: "Reduce budget",
    refresh_creative: "Refresh creatives",
  };
  return labels[actionType] || actionType;
}
