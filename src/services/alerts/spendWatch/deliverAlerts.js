/**
 * Turn detected problems into bell notes and emails, without nagging.
 *
 * Rules (owner's, 2026-10-06): email once per problem, then at most one reminder a week while
 * it stays open. A problem that clears and comes back is new and emails again. Settings email
 * categories are respected (maybeSendAlert).
 *
 * State lives on the notification itself (`type: "alert"`, metadata.alert_key / cleared_at), so
 * there is no new table. A problem is only marked cleared when its campaign or account was
 * actually checked this hour: a Meta call that failed proves nothing.
 */

import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

export const ALERT_TYPE = "alert";
const DAY_MS = 86400000;
const REMIND_AFTER_MS = 7 * DAY_MS;

/** A rejected ad goes into the campaign's history too ("Meta rejected an ad"), once per alert. */
async function recordRejection(admin, userId, p) {
  try {
    const { data: campaign } = await admin.from("campaigns").select("id")
      .eq("user_id", userId).eq("meta_campaign_id", String(p.campaignId)).maybeSingle();
    if (!campaign) return;
    const { data: plan } = await admin.from("campaign_plans").select("id").eq("campaign_id", campaign.id).maybeSingle();
    if (plan) await appendAuditEntry(admin, plan.id, { action: "ad_rejected", meta_ad_id: String(p.scope), by: "meta" });
  } catch (err) {
    console.warn("[spendWatch] rejection history write failed:", err?.message);
  }
}

async function openAlerts(admin, userId, now) {
  const { data } = await admin.from("notifications").select("id, created_at, metadata")
    .eq("user_id", userId).eq("type", ALERT_TYPE)
    .gte("created_at", new Date(now - 30 * DAY_MS).toISOString());
  return (data || []).filter((n) => n.metadata?.alert_key && !n.metadata?.cleared_at);
}

/**
 * @param {object[]} problems  from detectProblems
 * @param {Set<string>} checked  every scope id (campaign, ad, account) Meta answered for this run
 * @param {object} [opts]
 * @param {string[]} [opts.clearKinds]  only these alert kinds may be cleared. A webhook about one
 *   object checks its status, not its spend, so it must never clear a "stopped spending" alert
 *   on the same campaign. Omitted (the hourly check) = every kind was checked.
 * @returns {Promise<{ sent: number, cleared: number }>}
 */
export async function deliverAlerts(admin, userId, problems, checked, { now = Date.now(), clearKinds = null } = {}) {
  const open = await openAlerts(admin, userId, now);
  const live = new Set(problems.map((p) => p.key));
  let sent = 0;
  let cleared = 0;

  for (const p of problems) {
    const recent = open.some((n) => n.metadata.alert_key === p.key && now - Date.parse(n.created_at) < REMIND_AFTER_MS);
    if (recent) continue;
    const { error } = await admin.from("notifications").insert({
      user_id: userId,
      campaign_id: p.campaignId,
      type: ALERT_TYPE,
      title: p.title,
      body: p.body,
      is_critical: true,
      metadata: { alert_key: p.key, scope_id: p.scope, campaign_name: p.campaignName },
    });
    if (error) {
      console.warn("[spendWatch] alert insert failed:", error.message);
      continue;
    }
    // The title already names the campaign, so the email doesn't repeat it under the heading.
    await maybeSendAlert(admin, userId, p.category, { title: p.title, body: p.body });
    if (p.key.startsWith("ad_rejected:") && p.campaignId) await recordRejection(admin, userId, p);
    sent++;
  }

  for (const n of open) {
    if (live.has(n.metadata.alert_key) || !checked.has(String(n.metadata.scope_id))) continue;
    if (clearKinds && !clearKinds.includes(n.metadata.alert_key.split(":")[0])) continue;
    await admin.from("notifications")
      .update({ metadata: { ...n.metadata, cleared_at: new Date(now).toISOString() } })
      .eq("id", n.id);
    cleared++;
  }
  return { sent, cleared };
}
