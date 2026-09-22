/**
 * One activation nudge, start to finish: analyse, then show them.
 *
 * ⚠️ BLOT PAYS. `publicSource` puts the whole read on the public spend meter, so the
 * owner's trial credits are untouched. The alternative — debiting them — means
 * answering "we spent one on you without asking" when they wonder where it went, and
 * the trial credits are the thing we want them spending on their own curiosity.
 *
 * ⚠️ THE NOTIFICATION IS ALSO THE FIRE-ONCE RECORD, so it is written LAST and only on
 * a real send. Writing it first would mean a failed analysis still marked the owner as
 * nudged, and they would never be offered this again.
 *
 * ⚠️ NOTHING HERE MAY THROW PAST THE SWEEP. One broken account must not cost every
 * other owner their morning.
 */

import { analyzeCampaign } from "@/services/analysis/onDemand/analyzeCampaign";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { sendActivationEmail } from "@/services/email/activationEmail";
import { activationNotification } from "./activationCopy";
import { ACTIVATION_TYPE } from "./findDueAccounts";

/**
 * @param {object} admin - service-role client
 * @param {object} account - one entry from findDueAccounts
 * @param {{ dryRun?: boolean }} [opts] - dryRun analyses and reports, sends nothing
 * @returns {Promise<{ status: "sent"|"skipped"|"failed", subject?: string, error?: string }>}
 */
export async function runActivation(admin, account, { dryRun = false } = {}) {
  const { userId, email, campaign, accessToken, timeZone, currency } = account;
  if (!accessToken) return { status: "skipped", error: "meta_disconnected" };

  let result;
  try {
    result = await analyzeCampaign({
      adminClient: admin,
      userId,
      accessToken,
      metaCampaignId: campaign.meta_campaign_id,
      campaign,
      timeZone,
      // ⚠️ This is the line that makes it free for them. See analysisMeter.
      publicSource: PUBLIC_SPEND_SOURCES.ACTIVATION,
    });
  } catch (err) {
    console.error(`[activation] analysis failed for ${userId}:`, err?.message);
    return { status: "failed", error: err?.message || "analysis failed" };
  }

  // The campaign is live but Meta has served it nothing, or its results cannot be
  // counted. There is no number to lead with and no read to open, so say nothing —
  // tomorrow's window comes round on its own, and by then it may have delivered.
  if (!result?.ok) return { status: "skipped", error: result?.error || "nothing to report" };

  const signal = await readSignal(admin, userId, campaign.meta_campaign_id);
  const copy = activationNotification({ campaignName: campaign.name, signal, currency });

  if (dryRun) return { status: "skipped", error: "dry_run", subject: copy.body };

  // Best-effort: a delivered report the owner can open in-app is worth having even if
  // the email bounces, so an email failure does not abandon the notification.
  const sent = await sendActivationEmail({
    to: email,
    campaignName: campaign.name,
    campaignEntityId: result.campaign_entity_id || campaign.id,
    signal,
    currency,
  }).catch((err) => ({ success: false, error: err?.message }));
  if (!sent?.success) console.warn(`[activation] email failed for ${userId}:`, sent?.error);

  const { error } = await admin.from("notifications").insert({
    user_id: userId,
    campaign_id: campaign.meta_campaign_id,
    type: ACTIVATION_TYPE,
    title: copy.title,
    body: copy.body,
    is_critical: false,
    metadata: {
      // ⚠️ The UUID, not the Meta id. The click opens the Report tab, and that route
      // is addressed by the campaign entity — without this it falls through to chat.
      campaign_entity_id: result.campaign_entity_id || campaign.id,
      campaign_name: campaign.name,
      paid_by: "blot",
    },
  });
  if (error) {
    // ⚠️ The insert IS the fire-once record. If it failed, the owner may get this
    // again tomorrow — annoying, and much better than a silent double charge to Blot
    // being invisible because nobody wrote down that the first one happened.
    console.error(`[activation] notification insert failed for ${userId}:`, error.message);
    return { status: "failed", error: error.message };
  }

  return { status: "sent", subject: copy.body };
}

/**
 * The numbers the subject line leads with, read back from the row the analysis just
 * wrote. `analyzeCampaign` returns a verdict and a health grade but not the totals,
 * and `break_even_signal` already carries spend, results, cost per result and the
 * objective's own word for what a result IS.
 */
async function readSignal(admin, userId, metaCampaignId) {
  const { data } = await admin
    .from("campaign_health_scores")
    .select("break_even_signal")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.break_even_signal || {};
}
