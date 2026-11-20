/**
 * A Meta webhook about one ad, ad set or campaign: the fast path for the problems the hourly
 * spend watch also catches (a rejected ad, a flagged ad or ad set, a campaign that stopped).
 *
 * The webhook is a PING, never the facts. Meta documents that a notification only says
 * "something changed", and the payload of effective_status is undocumented, so this always
 * reads the object's current state from Meta and decides from that. Then it goes through the
 * SAME detectProblems and deliverAlerts as the hourly check, with the same alert keys, so a
 * problem seen by both is emailed once. Same paid rule: the campaign's agent must be on and the
 * owner entitled (watchedCampaignName). Most events stop before any Meta call (worthReading).
 */

import { createMetaClient } from "@/services/integrations/meta";
import { detectProblems } from "../spendWatch/detectProblems";
import { deliverAlerts } from "../spendWatch/deliverAlerts";
import { ownerHasWatchedCampaign, watchedCampaignName } from "../spendWatch/watchedCampaigns";
import { neverAlerts, worthReading } from "./worthReading";

export const WEBHOOK_FIELDS = new Set(["effective_status", "with_issues_ad_objects", "in_process_ad_objects"]);
// The kinds one object's status can prove or disprove. Spend alerts are the hourly check's.
const KINDS = ["ad_rejected", "flagged", "not_running"];
const LEVELS = { AD: "ad", ADGROUP: "ad", AD_SET: "adset", ADSET: "adset", CAMPAIGN: "campaign" };
const FIELDS = {
  ad: "id,name,effective_status,issues_info,campaign_id",
  adset: "id,name,effective_status,issues_info,campaign_id",
  campaign: "id,name,effective_status,issues_info",
};

export const objectIdFrom = (v) => v?.id || v?.object_id || v?.ad_id || v?.adgroup_id || null;

/** The object's current state from Meta. Asks Meta what it is when the webhook didn't say. */
export async function fetchAdObject(accessToken, id, levelHint = null) {
  const client = createMetaClient(accessToken);
  let level = LEVELS[String(levelHint || "").toUpperCase()] || null;
  if (!level) {
    const probe = await client.request(`/${id}`, { params: { metadata: 1, fields: "id" } });
    level = LEVELS[String(probe?.metadata?.type || "").toUpperCase()] || null;
    if (!level) return null;
  }
  const o = await client.request(`/${id}`, { params: { fields: FIELDS[level] } });
  return {
    id: o.id,
    name: o.name,
    level,
    effectiveStatus: o.effective_status,
    issues: (o.issues_info || []).map((i) => i.error_summary || i.error_message).filter(Boolean),
    campaignId: level === "campaign" ? o.id : o.campaign_id,
  };
}

/** One object, shaped as the hourly snapshot so detectProblems reads it the same way. */
export function objectSnapshot(obj, campaignName, accountId) {
  const isCampaign = obj.level === "campaign";
  const bad = obj.effectiveStatus === "WITH_ISSUES" || (obj.issues.length && obj.effectiveStatus !== "DISAPPROVED");
  const campaign = {
    id: obj.campaignId,
    name: campaignName,
    // Only the campaign's own status speaks for the campaign. No spend numbers: none of the
    // spend checks can fire from here, by design.
    effectiveStatus: isCampaign ? obj.effectiveStatus : "ACTIVE",
    issues: isCampaign ? obj.issues : [],
    dailyBudget: 0, lifetimeBudget: 0, budgetRemaining: null, spendCap: 0, lifetimeSpend: 0,
    spendToday: 0, spendYesterday: 0,
    rejectedAds: obj.level === "ad" && obj.effectiveStatus === "DISAPPROVED" ? [{ id: obj.id, name: obj.name }] : [],
    flagged: !isCampaign && bad ? [{ id: obj.id, name: obj.name, level: obj.level === "ad" ? "ad" : "ad set", reason: obj.issues[0] || null }] : [],
  };
  return { account: { id: accountId, canDeliver: true }, clock: { hour: 0 }, campaigns: [campaign] };
}

export async function ownersOf(admin, adAccountId) {
  const bare = String(adAccountId).replace(/^act_/, "");
  const { data } = await admin.from("user_integrations").select("user_id, access_token")
    .eq("platform", "meta").eq("is_active", true).in("ad_account_id", [bare, `act_${bare}`]);
  return (data || []).filter((r) => r.access_token);
}

/** @returns {Promise<{ sent: number, owners: number, skipped?: string }>} */
export async function handleAdObjectChange(admin, adAccountId, value, { field = null, fetchObject = fetchAdObject } = {}) {
  const id = objectIdFrom(value);
  if (!id) return { sent: 0, owners: 0, skipped: "no object id" };
  if (neverAlerts(value)) return { sent: 0, owners: 0, skipped: "creative" };
  let sent = 0;
  let read = 0;
  const owners = await ownersOf(admin, adAccountId);
  for (const { user_id: userId, access_token: token } of owners) {
    try {
      if (!(await ownerHasWatchedCampaign(admin, userId))) continue;
      if (!(await worthReading(admin, userId, field, value, id))) continue;
      read++;
      const obj = await fetchObject(token, id, value?.level);
      if (!obj?.campaignId) continue;
      const name = await watchedCampaignName(admin, userId, obj.campaignId);
      if (!name) continue;
      const problems = detectProblems(objectSnapshot(obj, name, `act_${String(adAccountId).replace(/^act_/, "")}`));
      const res = await deliverAlerts(admin, userId, problems, new Set([String(obj.id)]), { clearKinds: KINDS });
      sent += res.sent;
    } catch (err) {
      console.warn(`[webhook:meta] ${id} for ${userId} failed:`, err?.message);
    }
  }
  return { sent, owners: owners.length, read };
}
