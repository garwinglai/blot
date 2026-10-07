/**
 * Email the owner when the daily agent stops watching a campaign that is still spending.
 *
 * The bell note alone was not enough: an owner who never opens Blot keeps paying Meta while
 * nobody reads the campaign, and silence reads as "all fine". Only the reasons that leave live
 * ads unwatched email. A campaign that stopped on its own has nothing left to watch. A trial
 * that ended gets its own email instead (services/trialEnded), which says everything that stops.
 *
 * One email per owner per reason per day, so ten campaigns running out of credits on the same
 * morning send one email, not ten. The schedule stays paused until the owner turns it back on,
 * so this cannot repeat on its own.
 */

import { maybeSendAlert } from "@/services/email/campaignAlerts";

const BILLING = "/home?panel=settings&tab=billing";
const INTEGRATIONS = "/home?panel=settings&tab=integrations";
const DAY_MS = 86400000;

export const STOPPED_EMAILS = {
  out_of_credits: {
    title: (name) => `Blot stopped checking ${name}`,
    body: (name) => `${name} is still running on Meta and spending your budget, but Blot is no longer checking it because you're out of credits. Blot also stops emailing you when something breaks, like a rejected ad or a campaign that stops spending. Add credits or move to a bigger plan, then turn the agent back on.`,
    ctaPath: BILLING,
    ctaLabel: "Add credits",
  },
  // Blot can't reach Meta here, so it can't confirm the campaign is still running.
  meta_disconnected: {
    title: (name) => `Blot can't check ${name}`,
    body: (name) => `${name} may still be running on Meta, but Blot can't reach your Meta account, so nobody is checking it. Reconnect Meta in Settings, then turn the agent back on.`,
    ctaPath: INTEGRATIONS,
    ctaLabel: "Reconnect Meta",
  },
};

/** True when this owner already got a pause notice for this reason in the last day. */
async function alreadyToldToday(admin, userId, reason, now) {
  const { data } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("type", "scheduled_report")
    .eq("metadata->>paused_reason", reason)
    .gte("created_at", new Date(now - DAY_MS).toISOString())
    .limit(1);
  return (data || []).length > 0;
}

/**
 * Call BEFORE the pause notification is written, or the dedupe finds its own row.
 *
 * @returns {Promise<boolean>} whether an email was attempted (Settings may still turn it off)
 */
export async function emailStoppedWatching(admin, { userId, reason, campaignName, stillLive, now = Date.now() }) {
  const copy = STOPPED_EMAILS[reason];
  if (!copy || !stillLive || !userId) return false;
  try {
    if (await alreadyToldToday(admin, userId, reason, now)) return false;
    const name = campaignName || "Your campaign";
    await maybeSendAlert(admin, userId, "account_issues", {
      title: copy.title(name),
      body: copy.body(name),
      ctaPath: copy.ctaPath,
      ctaLabel: copy.ctaLabel,
    });
    return true;
  } catch (err) {
    console.warn("[scheduler] stopped-watching email failed:", err?.message);
    return false;
  }
}
