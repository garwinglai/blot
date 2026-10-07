/**
 * The day a free trial ends, tell the person exactly what stops. Runs in the hourly
 * lifecycle-emails sweep, because the person this is for is, by definition, not in the app.
 *
 * Who: never subscribed, trial ended in the last 2 days (so one missed hour loses nobody, and
 * a deploy never mails people whose trial ended weeks ago). Once per person: the bell note it
 * writes is the record. Sent whatever the email settings say: it is about their account, not a
 * marketing or alert email.
 */

import { trialEndsAt, neverSubscribed } from "@/lib/billing/trial";
import { sendCriticalAlert } from "@/services/email/campaignAlerts";

export const TYPE = "trial_ended";
const DAY_MS = 86400000;
const WINDOW_MS = 2 * DAY_MS;
// The longest trial anyone could be on, comped days included, so the scan stays bounded.
const SCAN_DAYS = 90;

export function trialEndedCopy(liveCount) {
  // No count: Blot's own "live" can lag Meta (a campaign paused in Ads Manager still reads live
  // here until something refreshes it), and a wrong number in this email is worse than none.
  const watching = liveCount > 0
    ? "Your live campaigns keep running on Meta and spending, but nobody is watching them now. "
    : "";
  return {
    title: "Your Blot trial has ended",
    body: "Your free trial ended, so these stop today:\n"
      + "• Blot's morning check on your campaigns\n"
      + "• Emails when an ad is rejected, a campaign stops spending, or it spends past its budget\n"
      + "• Building and changing campaigns and ads with Blot\n\n"
      + `${watching}Choose a plan to pick up right where you left off.`,
    // The bell is one line, so it gets the short version.
    note: "Your free trial ended. Choose a plan to keep Blot watching your campaigns.",
  };
}

/** Trials that ended inside the window, with the account they belong to. */
export async function findJustEnded(admin, now) {
  const { data: grants } = await admin.from("trial_grants")
    .select("first_user_id, trial_started_at, trial_extra_days")
    .gte("trial_started_at", new Date(now - SCAN_DAYS * DAY_MS).toISOString())
    .not("first_user_id", "is", null);
  return (grants || []).filter((g) => {
    const ends = Date.parse(trialEndsAt(g.trial_started_at, g.trial_extra_days || 0) || "");
    return Number.isFinite(ends) && ends <= now && now - ends < WINDOW_MS;
  }).map((g) => g.first_user_id);
}

async function shouldSend(admin, userId) {
  const { data: uc } = await admin.from("user_credits").select("plan, subscription_status").eq("user_id", userId).maybeSingle();
  if (!neverSubscribed({ plan: uc?.plan, subscriptionStatus: uc?.subscription_status })) return false;
  const { data: told } = await admin.from("notifications").select("id").eq("user_id", userId).eq("type", TYPE).limit(1);
  return !(told || []).length;
}

/** @returns {Promise<{ sent: string[], wouldSend?: string[] }>} */
export async function sendTrialEndedEmails(admin, { now = Date.now(), dryRun = false } = {}) {
  const due = [];
  for (const userId of await findJustEnded(admin, now)) {
    if (await shouldSend(admin, userId)) due.push(userId);
  }
  if (dryRun) return { sent: [], wouldSend: due };

  const sent = [];
  for (const userId of due) {
    const { count } = await admin.from("campaigns").select("id", { count: "exact", head: true })
      .eq("user_id", userId).eq("status", "live");
    const { title, body, note } = trialEndedCopy(count || 0);
    // The note first: it is the once-only record, so a failed email is not retried into a duplicate.
    const { error } = await admin.from("notifications").insert({ user_id: userId, type: TYPE, title, body: note, is_critical: false });
    if (error) continue;
    await sendCriticalAlert(admin, userId, { title, body, ctaPath: "/home?panel=settings&tab=billing", ctaLabel: "Choose a plan" });
    sent.push(userId);
  }
  return { sent };
}
