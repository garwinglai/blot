/**
 * Who gets Blot's first read this morning.
 *
 * ⚠️ THE EXPENSIVE CHECKS COME LAST, ON PURPOSE. The window filter is free and throws
 * away 23 hours out of 24, so it runs first over one query's worth of rows. Only what
 * survives it costs a per-user read, and only what survives THOSE costs an analysis.
 * Reversing the order would mean an auth lookup per connected account per hour.
 *
 * ⚠️ FIRE-ONCE IS THE NOTIFICATION, NOT A COLUMN. A prior `activation` notification is
 * the record that Blot has already done this for them, so it can never happen twice
 * without a schema change to track it. Deliberately checked BEFORE the analysis, since
 * the cost of the analysis is the thing worth not repeating.
 *
 * ⚠️ AND THE ANALYSIS ITSELF IS THE OTHER HALF OF FIRE-ONCE. `analyses > 0` disqualifies,
 * so the moment this runs — or the owner runs their own — they stop being a candidate.
 * Two independent reasons to never send twice, because sending twice is the failure
 * that would matter.
 */

import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";
import { getTrialRecord } from "@/lib/billing/trialStore";
import { trialState, neverSubscribed } from "@/lib/billing/trial";
import { isMorningAfterSignup, inMorningWindow } from "./activationWindow";

/** The notification type that both delivers the nudge and records that it happened. */
export const ACTIVATION_TYPE = "activation";

/**
 * @param {object} admin - service-role client
 * @param {{ now?: Date, limit?: number }} [opts] - `limit` caps the analyses one sweep starts
 * @returns {Promise<Array<{userId, email, timeZone, currency, accessToken, campaign}>>}
 */
export async function findDueAccounts(admin, { now = new Date(), limit = 2 } = {}) {
  // One query for every connected Meta account, then group by owner. Grouping in
  // memory rather than querying per user keeps the hourly sweep to a single read on
  // the 23 hours when nobody is due.
  const { data: rows } = await admin
    .from("user_integrations")
    .select("user_id, id, access_token, ad_account_id, created_at, metadata")
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (!rows?.length) return [];

  const byUser = new Map();
  for (const r of rows) {
    if (!byUser.has(r.user_id)) byUser.set(r.user_id, []);
    byUser.get(r.user_id).push(r);
  }

  const due = [];
  for (const [userId, accountRows] of byUser) {
    if (due.length >= limit) break;

    // ⚠️ THE DEFAULT ACCOUNT'S ZONE, not the first row's. An owner with two ad
    // accounts is usually running two businesses, and the rows arrive ordered so
    // this resolution is stable. See defaultAdAccount.js.
    const account = defaultAdAccountRow(accountRows);
    const timeZone = account?.metadata?.ad_account_timezone || null;
    if (!timeZone || !inMorningWindow(now, timeZone)) continue;

    const candidate = await qualify(admin, { userId, timeZone, now, account });
    if (candidate) due.push(candidate);
  }
  return due;
}

/** Everything about one account that costs a read. Returns null the moment it fails. */
async function qualify(admin, { userId, timeZone, now, account }) {
  // Never analyzed anything. This is both the eligibility rule and half of fire-once.
  const { count: analyses } = await admin
    .from("campaign_health_scores")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if ((analyses ?? 0) > 0) return null;

  // Never nudged. The other half of fire-once.
  const { count: nudges } = await admin
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("type", ACTIVATION_TYPE);
  if ((nudges ?? 0) > 0) return null;

  // Something live to report on.
  const campaign = await pickCampaign(admin, userId);
  if (!campaign) return null;

  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  const user = authUser?.user || null;
  if (!user?.email) return null;

  // The morning AFTER they signed up, in their zone.
  if (!isMorningAfterSignup(user.created_at, now, timeZone)) return null;

  // ⚠️ TRIAL ONLY. A free analysis on Blot's tab is a trial courtesy; running one for
  // an account whose trial lapsed weeks ago is paying to talk to someone who already
  // left. A subscriber is skipped too — they are not being activated, they are using it.
  const { data: uc } = await admin
    .from("user_credits")
    .select("plan, subscription_status")
    .eq("user_id", userId)
    .maybeSingle();
  const acct = { plan: uc?.plan, subscriptionStatus: uc?.subscription_status };
  if (!neverSubscribed(acct)) return null;

  const { startedAt, extraDays } = await getTrialRecord({
    email: user.email,
    accountCreatedAt: user.created_at,
  });
  if (trialState({ ...acct, startedAt, extraDays }).expired) return null;

  return {
    userId,
    email: user.email,
    timeZone,
    // The ad account's currency, because every number in the email came from Meta in
    // it. Printing a German advertiser's spend with a dollar sign is the kind of
    // detail that decides whether they believe the rest.
    currency: account?.metadata?.ad_account_currency || "USD",
    accessToken: account?.access_token || null,
    campaign,
  };
}

/**
 * Which campaign Blot reads.
 *
 * The most recently launched live one, because that is the campaign the owner is
 * actually thinking about. There is no spend floor: the analyzer has none either, and
 * it says plainly what it cannot call yet and when it will be able to — which on a
 * three-day-old campaign is a more useful thing to receive than silence.
 */
async function pickCampaign(admin, userId) {
  const { data } = await admin
    .from("campaigns")
    .select("id, name, status, meta_campaign_id, product_id, went_live_at, created_at")
    .eq("user_id", userId)
    .eq("status", "live")
    .not("meta_campaign_id", "is", null)
    .order("went_live_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0] || null;
}
