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

import { writeProductLearnings, planLaunchDate } from "./writeProductLearnings";
import { findCampaignPlan } from "@/lib/ads/findCampaignPlan";
import { isImportedPlan } from "./importedPlan";
import { evaluateAdCohort } from "./evaluateAdWinners";
import { resolveAdGenome } from "./resolveAdGenome";
import { buildCreativeObservations } from "./buildCreativeObservations";

/**
 * Read this campaign's per-ad creative outcome as confound-aware, graded
 * observations — the genome-learning capture. Compares WITHIN each ad set (the
 * only clean unit), measures Meta's allocation so a lopsided CBO delivery is
 * flagged not trusted, and joins the winning/losing ads back to their creative
 * genome (Blot-created ads only; imported campaigns record the facts with a null
 * genome). Each set is read twice — once by ad, once with its ads pooled into their
 * ANGLES — because an angle can carry more than one execution and "which ad won" stops
 * answering "which argument won" the moment it does. Returns null when the campaign has
 * no rankable ad set (< 2 delivering ads anywhere) so writeProductLearnings falls back to
 * its legacy path.
 */
export async function buildCreativeLearning(adminClient, userId, fresh, trigger) {
  const ads = (Array.isArray(fresh?.adSummaries) ? fresh.adSummaries : []).map((a) => ({
    id: a.id,
    adsetId: a.adsetId || null,
    conversions: a.conversions || 0,
    impressions: a.impressions || 0,
    ctr: a.ctr || 0,
    cpa_cents: a.costPerResult || 0, // costPerResult is already cents
    spend_cents: a.spend || 0,
  }));
  const learningStatusByAdSet = {};
  for (const s of Array.isArray(fresh?.adSetSummaries) ? fresh.adSetSummaries : []) {
    if (s?.id) learningStatusByAdSet[s.id] = s.learningStatus || null;
  }
  // wrap_up = the campaign finished its planned flight; early_pause = stopped
  // short, so the read is partial (caps confidence at moderate).
  const completed = trigger === "wrap_up";

  /**
   * ⚠️ THE GENOME IS RESOLVED BEFORE THE READ, AND FOR EVERY AD. It used to be read
   * after, from the winners and losers the cohort had already picked — which was enough
   * to label a winner and is not enough to POOL, because pooling an angle needs every ad
   * that carried it, including the ones the ad read set aside as inconclusive. An angle
   * missing one of its ads pools to the wrong cost and the wrong impression share.
   */
  const genome = await resolveAdGenome(adminClient, userId, ads.map((a) => a.id));
  const angleOf = (ad) => genome.get(ad.id)?.angle || null;
  const tagsOf = (ad) => genome.get(ad.id)?.tags || null;

  const cohort = evaluateAdCohort(ads, { learningStatusByAdSet, completed, angleOf, tagsOf });
  if (!cohort.adSets.length) return null;

  return buildCreativeObservations(cohort, genome);
}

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

  // Optimization event: prefer the ad-set event, then its optimization GOAL
  // (Lead-Gen has no custom_event_type, so conversion_event is null but goal is
  // "Leads"), then the campaign-level equivalents (Advantage+ carries it there).
  const optOf = (o) => o?.conversion_event || o?.goal || null;
  const optimizationEvent =
    adsets.map((a) => optOf(a?.optimization)).find(Boolean) ||
    optOf(cd?.optimization) ||
    null;

  // Flight length = the calendar span of days the campaign actually delivered
  // (first → last day with data, inclusive). Using start→now instead would return
  // the campaign object's AGE — 272 days for a campaign that ran 40 — which is
  // useless for comparison. dailyRaw is the per-day rows fetchFreshData exposes.
  let durationDays = null;
  const dates = (Array.isArray(fresh?.dailyRaw) ? fresh.dailyRaw : [])
    .map((r) => r?.dateStart)
    .filter(Boolean)
    .sort();
  if (dates.length) {
    const first = new Date(dates[0]).getTime();
    const last = new Date(dates[dates.length - 1]).getTime();
    if (Number.isFinite(first) && Number.isFinite(last) && last >= first) {
      durationDays = Math.max(1, Math.round((last - first) / 86400000) + 1);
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
 * early_pause when a Blot plan carries no launch/duration to judge against. A campaign
 * built outside Blot with no end date set on Meta had no planned flight, so ending it
 * is not stopping early: it wraps up.
 */
export function pickTrigger(plan, now = Date.now()) {
  const gp = plan?.plan_data?.game_plan || {};
  const launchDate = planLaunchDate(plan?.plan_data);
  const launch = launchDate ? new Date(launchDate) : null;
  const duration = Number(gp.duration_days) || Number(plan?.plan_data?.schedule?.duration_days) || null;
  if (!duration && isImportedPlan(plan?.plan_data)) return "wrap_up";
  if (launch && !Number.isNaN(launch.getTime()) && duration) {
    const end = new Date(launch);
    end.setDate(end.getDate() + duration);
    if (now >= end.getTime()) return "wrap_up";
  }
  return "early_pause";
}

// The campaigns entity id for a Meta campaign (latest, if duplicated). The link
// writeProductLearnings walks to reach the product (campaigns.product_id).
async function resolveCampaignEntityId(adminClient, userId, metaCampaignId) {
  const { data: camp } = await adminClient
    .from("campaigns")
    .select("id")
    .eq("meta_campaign_id", metaCampaignId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return camp?.id || null;
}

/**
 * Resolve the plan behind a live/ended campaign: the same row the analysis reads (findCampaignPlan,
 * by the campaign ENTITY, newest first), with the meta id only as the fallback for a plan that was
 * never linked to an entity. A campaign built outside Blot already has one by now: the analysis
 * makes it on its first read (importedPlan), before this runs.
 *
 * The returned plan carries BOTH the meta id (campaign_id — the ledger read keys on it) AND the
 * entity link (campaign_entity_id — product resolution walks it), attached in memory when the row
 * stored only one, so an older plan doesn't silently orphan the learning or its product.
 */
export async function resolvePlanForCampaign(adminClient, userId, metaCampaignId) {
  const entityId = await resolveCampaignEntityId(adminClient, userId, metaCampaignId);
  let { plan } = await findCampaignPlan(adminClient, userId, entityId || metaCampaignId);
  if (!plan && entityId) ({ plan } = await findCampaignPlan(adminClient, userId, metaCampaignId));
  if (!plan) return null;
  if (!plan.campaign_id) plan = { ...plan, campaign_id: metaCampaignId };
  if (!plan.campaign_entity_id && entityId) plan = { ...plan, campaign_entity_id: entityId };
  return plan;
}

/**
 * @param {{ adminClient: object, userId: string, metaCampaignId: string, fresh: object, significant?: boolean }} args
 * @param {boolean} [args.significant] — the analyzer's own read is statistically
 *   sufficient (facts.significance.sufficient). Gates the mid-flight provisional
 *   write: a live campaign records a learning as soon as its read is real, not
 *   only when it ends. Ignored once the campaign has ended (that write is final).
 * @returns {Promise<boolean>} true if a learning was written
 */
export async function maybeCrystallizeLearnings({ adminClient, userId, metaCampaignId, fresh, significant = false }) {
  if (!adminClient || !userId || !metaCampaignId || !fresh) return false;
  const ended = isCampaignEnded(fresh);
  // Live campaign: only record a PROVISIONAL learning once the read is significant
  // (a real emerging result, not noise). Still-thin live campaigns record nothing.
  if (!ended && !significant) return false;

  const plan = await resolvePlanForCampaign(adminClient, userId, metaCampaignId);
  if (!plan) {
    console.log(`[crystallizeLearnings] no plan for ${metaCampaignId} — skipped`);
    return false;
  }
  if (!planLaunchDate(plan.plan_data)) return false;

  // Ended → a FINAL trigger (wrap_up / early_pause). Live-but-significant → a
  // PROVISIONAL "strategy_decision" trigger, which writeProductLearnings records
  // as blot_assessment "in_progress" and the upsert later overwrites with the
  // final row. Fill the config vector + learning status from the live campaign
  // when the plan (often inferred) doesn't carry them, so the learning is
  // comparable and gradeable, not economics-only.
  const trigger = ended ? pickTrigger(plan) : "strategy_decision";
  const creative = await buildCreativeLearning(adminClient, userId, fresh, trigger).catch((err) => {
    console.error("[crystallizeLearnings] creative genome:", err.message);
    return null;
  });
  if (creative?.creative_insights) {
    const ci = creative.creative_insights;
    console.log(
      `[crystallizeLearnings] creative capture: ${ci.ad_set_reads} ad-set read(s) — ${ci.head_to_head_reads} head-to-head, ${ci.meta_allocated_reads} meta-allocated; winning_angles=${JSON.stringify(creative.winning_angles)} losing_angles=${JSON.stringify(creative.losing_angles)}`,
    );
  } else {
    console.log("[crystallizeLearnings] creative capture: no rankable ad set (fewer than 2 delivering ads sharing a set) — recorded economics only");
  }
  await writeProductLearnings(adminClient, {
    userId,
    plan,
    trigger,
    liveOverrides: deriveLiveOverrides(fresh),
    creative,
  });
  return true;
}
