/**
 * Which live campaigns the spend watch covers. Alerts are a PAID feature (owner's call,
 * 2026-10-07), and they follow the daily agent: only a campaign whose agent is ON, for an
 * owner who pays or is inside a free trial AND still has credits. Out of credits or a trial
 * that ended means everything stops, alerts included. The emails for those two moments say so.
 */

import { getTrialRecord } from "@/lib/billing/trialStore";
import { getCredits } from "@/lib/billing/credits";
import { neverSubscribed, trialState } from "@/lib/billing/trial";

/** Is this owner entitled to paid features right now? The trial check fails OPEN like every other. */
export async function ownerIsEntitled(admin, userId) {
  const credits = await getCredits(userId, admin);
  if (!((credits.spendable ?? 0) > 0)) return false;
  const account = { plan: credits.plan, subscriptionStatus: credits.subscription_status };
  if (!neverSubscribed(account)) return credits.subscription_status !== "canceled";
  const { data } = await admin.auth.admin.getUserById(userId);
  const user = data?.user;
  const { startedAt, extraDays } = await getTrialRecord({ email: user?.email, accountCreatedAt: user?.created_at });
  return !trialState({ ...account, startedAt, extraDays }).expired;
}

/** @returns {Promise<Map<string, string[]>>} owner id → watched Meta campaign ids */
export async function watchedCampaignsByOwner(admin) {
  const { data: schedules } = await admin.from("campaign_schedules").select("campaign_entity_id").eq("is_active", true);
  const watchedIds = new Set((schedules || []).map((s) => s.campaign_entity_id));
  if (!watchedIds.size) return new Map();

  const { data: campaigns } = await admin.from("campaigns").select("id, user_id, meta_campaign_id")
    .eq("status", "live").not("meta_campaign_id", "is", null).in("id", [...watchedIds]);
  const byOwner = new Map();
  for (const c of campaigns || []) {
    if (!byOwner.has(c.user_id)) byOwner.set(c.user_id, []);
    byOwner.get(c.user_id).push(String(c.meta_campaign_id));
  }
  for (const userId of [...byOwner.keys()]) {
    if (!(await ownerIsEntitled(admin, userId))) byOwner.delete(userId);
  }
  return byOwner;
}

/**
 * Does this owner have ANY watched campaign? Database only, so a webhook can stop before
 * reading Meta for an owner nothing could alert (campaigns don't record their ad account).
 */
export async function ownerHasWatchedCampaign(admin, userId) {
  const { data: campaigns } = await admin.from("campaigns").select("id")
    .eq("user_id", userId).eq("status", "live").not("meta_campaign_id", "is", null);
  const ids = (campaigns || []).map((c) => c.id);
  if (!ids.length) return false;
  const { data: agents } = await admin.from("campaign_schedules").select("id")
    .in("campaign_entity_id", ids).eq("is_active", true).limit(1);
  if (!(agents || []).length) return false;
  return ownerIsEntitled(admin, userId);
}

/**
 * The same rule for one campaign, for a webhook that names it. Returns the campaign's name
 * when it is watched, else null.
 */
export async function watchedCampaignName(admin, userId, metaCampaignId) {
  const { data: campaign } = await admin.from("campaigns").select("id, name")
    .eq("user_id", userId).eq("meta_campaign_id", String(metaCampaignId)).eq("status", "live").maybeSingle();
  if (!campaign) return null;
  const { data: agents } = await admin.from("campaign_schedules").select("id")
    .eq("campaign_entity_id", campaign.id).eq("is_active", true).limit(1);
  if (!(agents || []).length) return null;
  return (await ownerIsEntitled(admin, userId)) ? campaign.name : null;
}
