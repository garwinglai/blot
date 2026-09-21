/**
 * One scheduled report, start to finish.
 *
 * This is the paid, opt-in monitoring the owner asked for by name: it runs the SAME
 * analysis the Analyze button runs, then points them at it. It never touches Meta —
 * recommendations land in `lifecycle_actions` and wait for a human, exactly as they
 * do when the owner runs the read themselves.
 *
 * ⚠️ EVERY EXIT RELEASES THE LEASE. A run that returns without clearing `claimed_at`
 * leaves a schedule permanently claimed and silently dead, so the completion write is
 * centralised in scheduleState and the whole body sits inside one try/finally-shaped
 * flow of explicit exits.
 *
 * ⚠️ NOTHING HERE MAY THROW PAST THE SWEEPER. One owner's broken campaign must not
 * cost every other owner their morning report; the sweeper also guards per-schedule,
 * and this is the inner belt to that braces.
 */

import { analyzeCampaign } from "@/services/analysis/onDemand/analyzeCampaign";
import { checkAnalysisCooldown } from "@/services/analysis/analysisCooldown";
import { measureActionOutcomes } from "@/services/analysis/measureActionOutcomes";
import { refreshMetaStatuses } from "@/services/meta/campaigns/refreshStatuses";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";
import { settleCreditCycle } from "@/lib/billing/creditCycle";
import { getCredits } from "@/lib/billing/credits";
import { getTrialRecord } from "@/lib/billing/trialStore";
import { trialState, neverSubscribed } from "@/lib/billing/trial";
import { completeRun } from "./scheduleState";
import { pauseSchedule } from "./pauseSchedule";
import { deliverReport } from "./deliverReport";

/** Write the ending state and hand the sweeper a one-word outcome. */
async function finish(admin, schedule, { status, error = null }) {
  await admin.from("campaign_schedules").update(completeRun(schedule, { status, error })).eq("id", schedule.id);
  return { status, error };
}

/**
 * @param {object} admin - service-role client
 * @param {object} schedule - a claimed campaign_schedules row
 * @returns {Promise<{ status: "ok"|"skipped"|"failed"|"paused", error?: string }>}
 */
export async function runSchedule(admin, schedule) {
  const { user_id: userId, campaign_entity_id: entityId } = schedule;

  // 1. The campaign still has to be worth reporting on. A schedule outlives the
  //    campaign it watches unless something notices, so this is checked first and
  //    pauses rather than skips — nothing about a dead campaign fixes itself.
  //
  //    ⚠️ ASK META FIRST. `campaigns.status` is a copy, and it goes stale the moment
  //    someone pauses the campaign in Ads Manager. Trusting it would spend a credit
  //    analysing a campaign that stopped days ago and email a report about it. Bounded
  //    and fail-open, so a slow Meta costs the stored status, not the run.
  //    ⚠️ SCOPED TO THE OWNER, and that is a tenancy boundary rather than a tidy
  //    filter. This runs on the admin client, which bypasses RLS, so without the
  //    user_id match a schedule row carrying someone else's campaign id would be
  //    analysed and the read delivered to whoever owns the schedule. The API refuses
  //    to write such a row (both POST and PATCH check ownership), and this is the
  //    second lock: a row that got there any other way finds nothing and pauses.
  const readCampaign = () =>
    admin
      .from("campaigns")
      .select("id, name, status, meta_campaign_id, product_id")
      .eq("id", entityId)
      .eq("user_id", userId)
      .maybeSingle();

  let { data: campaign } = await readCampaign();
  if (campaign?.meta_campaign_id) {
    await refreshMetaStatuses(admin, userId);
    ({ data: campaign } = await readCampaign());
  }

  if (!campaign || campaign.status !== "live" || !campaign.meta_campaign_id) {
    await pauseSchedule(admin, schedule, "campaign_not_live", campaign?.name || null);
    return { status: "paused", error: "campaign_not_live" };
  }
  schedule.meta_campaign_id = campaign.meta_campaign_id;

  // 2. Who is this, and are they still entitled to it. One auth read serves both the
  //    trial clock (which needs the email and signup date) and the report email.
  const { data: authUser } = await admin.auth.admin.getUserById(userId);
  const user = authUser?.user || null;

  // Bring a lapsed credit cycle up to date before judging the balance — the owner is
  // asleep, so this request is the one that has to do it for them.
  await settleCreditCycle(userId, admin);

  const credits = await getCredits(userId, admin);
  if (neverSubscribed({ plan: credits.plan, subscriptionStatus: credits.subscription_status })) {
    const { startedAt, extraDays } = await getTrialRecord({
      email: user?.email,
      accountCreatedAt: user?.created_at,
    });
    const state = trialState({ plan: credits.plan, subscriptionStatus: credits.subscription_status, startedAt, extraDays });
    if (state.expired) {
      await pauseSchedule(admin, schedule, "trial_ended", campaign.name);
      return { status: "paused", error: "trial_ended" };
    }
  }

  // ⚠️ CREDITS ARE THE ONLY OTHER LIMITER, BY DECISION. The one-analysis-for-life cap
  // that gates the Analyze button for free accounts does NOT apply here: during a
  // trial the balance is what bounds this, and a schedule that ran once and then hit
  // a lifetime cap every morning would be a feature that lies.
  if ((credits.spendable ?? 0) <= 0) {
    await pauseSchedule(admin, schedule, "out_of_credits", campaign.name);
    return { status: "paused", error: "out_of_credits" };
  }

  // 3. A token to read Meta with. Same resolution rule as every other reader: the
  //    owner's default ad account (see defaultAdAccount.js).
  const { data: rows } = await rowsForUser(admin, userId, "id, access_token, ad_account_id, created_at, metadata");
  const accessToken = defaultAdAccountRow(rows || [])?.access_token || null;
  if (!accessToken) {
    await pauseSchedule(admin, schedule, "meta_disconnected", campaign.name);
    return { status: "paused", error: "meta_disconnected" };
  }

  // 4. Don't pay to re-read data nobody has changed. If the owner ran Analyze
  //    themselves just before the schedule fired, that read IS this morning's report.
  const cooldown = await checkAnalysisCooldown({
    client: admin, userId, metaCampaignId: campaign.meta_campaign_id,
  });
  if (cooldown.blocked) {
    return finish(admin, schedule, { status: "skipped", error: "a fresh read already exists" });
  }

  // 5. The read itself. Meters its own credits (action: "analysis") and persists to
  //    the same tables the Report tab reads, so the link in the email is already live
  //    by the time it is sent.
  let result;
  try {
    result = await analyzeCampaign({
      adminClient: admin,
      userId,
      accessToken,
      metaCampaignId: campaign.meta_campaign_id,
      campaign,
      // The owner's own zone, so the report says "yesterday" about their yesterday.
      timeZone: schedule.timezone,
    });
  } catch (err) {
    console.error(`[scheduler] analysis failed for schedule ${schedule.id}:`, err?.message);
    return finish(admin, schedule, { status: "failed", error: err?.message || "analysis failed" });
  }

  // A campaign with nothing to say yet (launched yesterday, no delivery) is not a
  // failure and must not send an alarming email. It skips quietly and tries tomorrow.
  if (!result?.ok) {
    return finish(admin, schedule, { status: "skipped", error: result?.error || "no data yet" });
  }

  // 6. Close the action → outcome loop, which used to ride the daily metrics cron.
  //    The analysis above just refreshed this user's ledger, so this is the moment
  //    their past moves can be judged: did the budget increase actually work.
  //    Best-effort — Blot's learning must never cost the owner their report.
  //
  //    ⚠️ `reconcilePlanBudgets` did NOT come along, and that is a known gap. It needs
  //    the budget map produced by the importing campaign sync, and running that here
  //    would invent campaign rows as a side effect of a report. So a budget changed
  //    directly in Ads Manager still leaks into stale plan_data, as it did whenever
  //    the old cron missed a day. Worth its own fix, not a side door here.
  try {
    await measureActionOutcomes(admin, userId);
  } catch (err) { console.warn("[scheduler] outcome measurement failed:", err?.message); }

  await deliverReport(admin, { schedule, campaign, result, email: user?.email || null });

  return finish(admin, schedule, { status: "ok" });
}
