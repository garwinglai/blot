/**
 * Crystallize a campaign's final economics into product_learnings when it has
 * finished producing results — from the on-demand analyzer, so the learning loop
 * closes WITHOUT the cron.
 *
 * writeProductLearnings was only ever triggered by the cron on a phase transition
 * to "paused". With the cron paused, the ledger now fills (persistLedger) but
 * nothing distilled it into a learning. This fires the same writer from analyze,
 * so analyzing a finished campaign records what it taught us.
 *
 * Safe to call on every analysis: writeProductLearnings upserts per plan
 * (idempotent) and guards its own data sufficiency (>=3 days with data), so a
 * still-thin or just-launched campaign records nothing.
 */

import { writeProductLearnings } from "./writeProductLearnings";

/**
 * Config vector + learning status derived from the LIVE campaign, used to fill
 * product_learnings fields that a sparse (inferred) plan_data leaves null —
 * budget, duration, objective, optimization event, ad-set count, and Meta's
 * learning-phase status. Without this an on-demand learning is not comparable
 * (no config vector) or gradeable (no learning status). Every field is a
 * fallback: writeProductLearnings prefers plan_data and uses these only when it
 * is missing. All budgets in cents (fresh.campaignDetail is cents throughout).
 */
export function deriveLiveOverrides(fresh) {
  const cd = fresh?.campaignDetail || null;
  const adsets = Array.isArray(fresh?.adSetSummaries) ? fresh.adSetSummaries : [];

  // Worst-case learning status across ad sets — matches the cron's own rollup.
  let learningStatus = null;
  if (adsets.length) {
    learningStatus = adsets.find((a) => a?.learningStatus === "LEARNING")
      ? "LEARNING"
      : adsets.some((a) => a?.learningStatus === "LEARNING_LIMITED")
        ? "LEARNING_LIMITED"
        : adsets[0]?.learningStatus || null;
  }

  // Optimization event: prefer an ad set's conversion event, fall back to the
  // campaign-level one (Advantage+ Shopping carries it there).
  const optimizationEvent =
    adsets.map((a) => a?.optimization?.conversion_event).find(Boolean) ||
    cd?.optimization?.conversion_event ||
    null;

  // Flight length from the campaign's own start→end (end defaults to now if it's
  // still open), so an imported campaign gets a real duration.
  let durationDays = null;
  if (cd?.startTime) {
    const start = new Date(cd.startTime).getTime();
    const end = cd.endTime ? new Date(cd.endTime).getTime() : Date.now();
    if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
      durationDays = Math.max(1, Math.round((end - start) / 86400000));
    }
  }

  return {
    daily_budget_cents: cd?.dailyBudget || null,
    duration_days: durationDays,
    objective: cd?.objective || null,
    optimization_event: optimizationEvent,
    ad_set_count: adsets.length || null,
    learning_status: learningStatus,
  };
}

/**
 * Has the campaign stopped producing new results? Mirrors gatherFacts' own state
 * read: ended when Meta lists it non-ACTIVE (paused/archived/completed), OR when
 * it's delivered nothing in the last 7 days + today (budget exhausted / stopped).
 * A live, still-spending campaign returns false — its result isn't final yet.
 */
export function isCampaignEnded(fresh) {
  const effectiveStatus = fresh?.campaignDetail?.effectiveStatus || null;
  const deliveringNow = (fresh?.last7Days?.impressions || 0) > 0 || (fresh?.today?.impressions || 0) > 0;
  return (!!effectiveStatus && effectiveStatus !== "ACTIVE") || !deliveringNow;
}

/**
 * Past the planned flight end → a full "wrap_up" (blot_assessment: complete);
 * otherwise it stopped early → "early_pause" (complete_early_stop). Defaults to
 * early_pause when the plan carries no launch/duration to judge against.
 */
export function pickTrigger(plan, now = Date.now()) {
  const gp = plan?.plan_data?.game_plan || {};
  const launch = gp.launch_date ? new Date(gp.launch_date) : null;
  const duration = Number(gp.duration_days) || Number(plan?.plan_data?.schedule?.duration_days) || null;
  if (launch && !Number.isNaN(launch.getTime()) && duration) {
    const end = new Date(launch);
    end.setDate(end.getDate() + duration);
    if (now >= end.getTime()) return "wrap_up";
  }
  return "early_pause";
}

/**
 * @param {{ adminClient: object, userId: string, metaCampaignId: string, fresh: object }} args
 * @returns {Promise<boolean>} true if a learning was written
 */
export async function maybeCrystallizeLearnings({ adminClient, userId, metaCampaignId, fresh }) {
  if (!adminClient || !userId || !metaCampaignId || !fresh) return false;
  if (!isCampaignEnded(fresh)) return false; // still live — nothing final to learn yet

  // Latest plan for this campaign (campaign_plans.campaign_id is the meta id — the
  // same key the ledger rows and aggregateActualMetrics use).
  const { data: plan } = await adminClient
    .from("campaign_plans")
    .select("*")
    .eq("campaign_id", metaCampaignId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!plan || !plan.plan_data?.game_plan?.launch_date) return false;

  // Fill the config vector + learning status from the live campaign when the plan
  // (often inferred for imported campaigns) doesn't carry them — so the learning
  // is comparable and gradeable, not economics-only.
  await writeProductLearnings(adminClient, {
    userId,
    plan,
    trigger: pickTrigger(plan),
    liveOverrides: deriveLiveOverrides(fresh),
  });
  return true;
}
