/**
 * Close the action → outcome loop.
 *
 * Every executed move lands a decision_log row with a "before" snapshot (pre_metrics).
 * Nothing ever measured the "after", so decision_log.outcome / post_metrics sat empty and
 * Blot could log what it did but never learn whether it worked. This sweep reads each matured
 * move's own settled metrics and writes a verdict.
 *
 * ⚠️ IT RUNS FROM `analyzeCampaign`, ONCE PER READ — not from a cron, and not from the
 * scheduler. The sync-metrics cron this used to ride was deleted in the 2026-09 cleanup, and
 * for a while `runSchedule` was the only caller, which meant an owner without a paid schedule
 * never had a single move judged. The read is the right home: it refreshes the ledger this
 * sweep depends on moments earlier, and it is the one thing that happens on every campaign
 * somebody actually looks at.
 *
 * Settling-aware: a move is only judged once it is old enough that Meta's conversion
 * attribution (7-day click tail) has largely landed — max(monitor window, MIN_SETTLE_DAYS).
 * The daily re-pull keeps refreshing those days, so the numbers read here are the best
 * available. Removal moves (pause / archive) are judged on the PARENT campaign, since the
 * killed entity's own post-metrics are ~0 by design; every other move is judged on the entity
 * it targeted, at whatever grain it targeted (campaign / adset / ad).
 */

import { outcomeReadyDays } from "./actionMonitorWindows";
import { addUtcDays } from "@/lib/utils/dateFormat";

// A CPA move smaller than this is noise, not signal → "flat".
const CPA_MATERIAL_PCT = 15;
// Below this many conversions in a window there isn't enough signal to call it.
const MIN_CONVERSIONS = 3;
// A pre/post comparison window, in days, around the action (excludes the action day itself).
const COMPARE_WINDOW_DAYS = 7;
// A move whose subject has NO ledger rows at all isn't "flat" or "too thin" — it is
// unmeasured, usually because the grain it targeted was missing from the ledger. Since
// this sweep stamps measured_at and never revisits a row, stamping those would freeze
// them at "inconclusive" permanently, which is exactly what happened: every measurable
// move in the dogfood account read inconclusive because no ad or ad-set rows existed.
// So we DEFER instead, and let a later run judge them once the ledger has backfilled.
// Past this many days the data is never coming, so we stop deferring and close the row.
const DEFER_LIMIT_DAYS = 45;
// Executed actions whose delivery effect is measurable on a real entity. Excludes `dismissed`
// (a declined recommendation, not a move — it carries executed_at but changed nothing),
// `resume` (its pre window is the paused period, so a CPA delta is degenerate), and
// `set_account_spend_cap` (account grain, no entity metrics to read). Keyed to the executed
// vocabulary in campaign-actions/execute (VALID_ACTIONS), NOT the recommendation verbs.
export const MEASURABLE_ACTIONS = ["scale", "reduce", "revert", "duplicate", "pause", "archive", "edit_adset", "add_creative"];
// Moves that take the entity OFF — judged on the parent campaign, not the dead entity.
const REMOVAL_ACTIONS = new Set(["pause", "archive"]);

const MS_DAY = 86400000;

/** Which entity a move's success is read against. Removal → parent campaign; else the target. */
export function measurementSubject(row) {
  if (REMOVAL_ACTIONS.has(row.action_type)) {
    return row.campaign_id ? { type: "campaign", id: row.campaign_id } : null;
  }
  const id = row.entity_id || row.campaign_id;
  if (!id) return null;
  return { type: row.entity_type || "campaign", id };
}

/** Sum the money + result columns across a set of daily rows. */
export function aggregate(rows) {
  return (rows || []).reduce(
    (a, r) => ({
      spend_cents: a.spend_cents + (r.spend_cents || 0),
      conversions: a.conversions + (r.conversions || 0),
      conversion_value_cents: a.conversion_value_cents + (r.conversion_value_cents || 0),
    }),
    { spend_cents: 0, conversions: 0, conversion_value_cents: 0 }
  );
}

const cpaCents = (agg) => (agg.conversions > 0 ? Math.round(agg.spend_cents / agg.conversions) : null);
const roas = (agg) => (agg.spend_cents > 0 ? agg.conversion_value_cents / agg.spend_cents : null);

/** Split daily rows into the windows strictly before / after the action day. */
export function splitPrePost(rows, executedDay) {
  const preStart = addUtcDays(executedDay, -COMPARE_WINDOW_DAYS);
  const postEnd = addUtcDays(executedDay, COMPARE_WINDOW_DAYS);
  const pre = [];
  const post = [];
  for (const r of rows || []) {
    if (!r.date) continue;
    if (r.date >= preStart && r.date < executedDay) pre.push(r);
    else if (r.date > executedDay && r.date <= postEnd) post.push(r);
  }
  return { pre, post };
}

/**
 * Verdict from the aggregated windows. Lower CPA is better. "inconclusive" when either
 * window is thin — an honest "we can't tell" beats a confident wrong call.
 *
 * ⚠️ "IMPROVED" IS A DIRECTION, NOT AN ACHIEVEMENT, AND ON ITS OWN IT TAUGHT BLOT THE WRONG
 * LESSON. A move that took cost per lead from $120 to $100 was stored as a win on a campaign
 * whose goal was $35, and that verdict is what accumulates into the learning the next plan is
 * built from. An autopilot has to know whether a move CLOSED THE GAP, not merely which way it
 * went. So the goal rides in and the verdict carries both halves.
 *
 * The outcome label is deliberately unchanged. Direction is real information, several things
 * already read it, and a move can be genuinely good without reaching a goal in one step. The
 * goal fields sit beside it rather than overriding it.
 *
 * @param {Object} preAgg
 * @param {Object} postAgg
 * @param {number|null} [goalCents] - the plan's committed cost per result. Absent on an
 *   imported campaign, or one built before commitments existed, and then the goal half is null
 *   rather than guessed.
 */
export function classifyOutcome(preAgg, postAgg, goalCents = null) {
  const preCpa = cpaCents(preAgg);
  const postCpa = cpaCents(postAgg);
  if (preAgg.conversions < MIN_CONVERSIONS || postAgg.conversions < MIN_CONVERSIONS || preCpa == null || postCpa == null) {
    return { outcome: "inconclusive", cpa_change_pct: null, ...goalBlank() };
  }
  const changePct = Math.round(((postCpa - preCpa) / preCpa) * 100);
  let outcome = "flat";
  if (changePct <= -CPA_MATERIAL_PCT) outcome = "improved";
  else if (changePct >= CPA_MATERIAL_PCT) outcome = "worse";
  return { outcome, cpa_change_pct: changePct, ...gradeAgainstGoal(preCpa, postCpa, goalCents) };
}

const goalBlank = () => ({ goal_cpa_cents: null, reached_goal: null, gap_closed_pct: null, post_vs_goal_pct: null });

/**
 * How much of the distance to the goal this move actually covered.
 *
 * ⚠️ THE GAP IS MEASURED FROM WHERE THE MOVE STARTED, not from zero. Closing $120 to $100
 * against a $35 goal is 24% of the gap, and that is the number worth learning from. Over 100%
 * means it went past the goal, which is true and worth saying rather than clamping away.
 *
 * ⚠️ NO GAP MEANS NO SCORE. When the campaign was already at or under its goal before the move
 * there is nothing to close, and dividing by that would produce a wild percentage off a tiny
 * denominator. `reached_goal` still answers the question that matters there.
 */
function gradeAgainstGoal(preCpa, postCpa, goalCents) {
  const goal = typeof goalCents === "number" && Number.isFinite(goalCents) && goalCents > 0 ? goalCents : null;
  if (goal == null) return goalBlank();
  const gap = preCpa - goal;
  return {
    goal_cpa_cents: goal,
    reached_goal: postCpa <= goal,
    gap_closed_pct: gap > 0 ? Math.round(((preCpa - postCpa) / gap) * 100) : null,
    // How far off it still is, which is the half an owner feels: +186% is nearly 3x the bar.
    post_vs_goal_pct: Math.round(((postCpa - goal) / goal) * 100),
  };
}

/** Build the post_metrics payload persisted onto the decision_log row. */
function buildPostMetrics(subject, preAgg, postAgg, verdict, windowDays) {
  return {
    subject_type: subject.type,
    subject_id: subject.id,
    window_days: windowDays,
    pre: { ...preAgg, cpa_cents: cpaCents(preAgg), roas: roas(preAgg) },
    post: { ...postAgg, cpa_cents: cpaCents(postAgg), roas: roas(postAgg) },
    cpa_change_pct: verdict.cpa_change_pct,
    // The goal half, so what a move achieved is stored beside which way it went. Null on a
    // campaign with no committed goal rather than absent, so a reader can tell "no goal" from
    // "not measured".
    goal_cpa_cents: verdict.goal_cpa_cents ?? null,
    reached_goal: verdict.reached_goal ?? null,
    gap_closed_pct: verdict.gap_closed_pct ?? null,
    post_vs_goal_pct: verdict.post_vs_goal_pct ?? null,
  };
}

/**
 * Measure every matured, unmeasured move for one user. Idempotent — it only touches rows
 * where measured_at IS NULL, and stamps measured_at so a row is judged exactly once. A move
 * whose subject has no ledger rows yet is DEFERRED (left unstamped) rather than closed as
 * inconclusive, so it gets a real verdict once the ledger backfills that grain.
 * Returns { measured, deferred } for logging. Never throws into the cron (best-effort).
 */
export async function measureActionOutcomes(adminClient, userId, now = new Date()) {
  const nowMs = now.getTime();
  const { data: rows, error } = await adminClient
    .from("decision_log")
    .select("id, campaign_id, action_type, entity_type, entity_id, executed_at")
    .eq("user_id", userId)
    .is("measured_at", null)
    .not("executed_at", "is", null)
    .is("error", null)
    .in("action_type", MEASURABLE_ACTIONS)
    .order("executed_at", { ascending: true })
    .limit(200);

  if (error) {
    console.error("[measureActionOutcomes]", error.message);
    return { measured: 0 };
  }

  // First pass: keep only rows whose full post window has settled AND synced, resolve each
  // one's measurement subject, and collect the union of all windows. outcomeReadyDays is the
  // SINGLE source this sweep and the analyzer's action ledger share, so "evaluated" and "has a
  // measured verdict" can never disagree.
  const due = [];
  const subjectIds = new Set();
  let minDate = null;
  let maxDate = null;
  for (const row of rows || []) {
    const elapsedDays = (nowMs - Date.parse(row.executed_at)) / MS_DAY;
    if (elapsedDays < outcomeReadyDays(row.action_type)) continue;
    const executedDay = row.executed_at.slice(0, 10);
    const subject = measurementSubject(row);
    if (subject) {
      subjectIds.add(subject.id);
      const winStart = addUtcDays(executedDay, -COMPARE_WINDOW_DAYS);
      const winEnd = addUtcDays(executedDay, COMPARE_WINDOW_DAYS);
      if (!minDate || winStart < minDate) minDate = winStart;
      if (!maxDate || winEnd > maxDate) maxDate = winEnd;
    }
    due.push({ row, subject, executedDay, elapsedDays });
  }
  if (due.length === 0) return { measured: 0 };

  // One batched read of every subject's daily rows across the union of all windows, grouped by
  // entity — avoids an N+1 SELECT per matured move. Meta ids are unique across grains, so the
  // entity_id filter is enough and grouping keys on (entity_type, entity_id).
  const byEntity = new Map();
  if (subjectIds.size > 0) {
    const { data: allMetrics } = await adminClient
      .from("campaign_metrics_daily")
      .select("date, entity_type, entity_id, spend_cents, conversions, conversion_value_cents")
      .eq("user_id", userId)
      .in("entity_id", [...subjectIds])
      .gte("date", minDate)
      .lte("date", maxDate);
    for (const m of allMetrics || []) {
      const key = `${m.entity_type}:${m.entity_id}`;
      if (!byEntity.has(key)) byEntity.set(key, []);
      byEntity.get(key).push(m);
    }
  }

  // The bar each of these moves was supposed to be closing on. One batched lookup per sweep.
  const goalByCampaign = await readGoalsByCampaign(adminClient, userId, due);

  let measured = 0;
  let deferred = 0;
  for (const { row, subject, executedDay, elapsedDays } of due) {
    let outcome = "inconclusive";
    let postMetrics = { reason: "no_subject" };

    if (subject) {
      const metricRows = byEntity.get(`${subject.type}:${subject.id}`) || [];
      // Nothing at all for this entity means the ledger has no rows at this grain yet,
      // not that the move did nothing. Leave measured_at NULL so a later run judges it
      // properly once the rows land, rather than freezing it at "inconclusive" forever.
      if (!metricRows.length && elapsedDays < DEFER_LIMIT_DAYS) {
        deferred += 1;
        continue;
      }
      const { pre, post } = splitPrePost(metricRows, executedDay);
      const preAgg = aggregate(pre);
      const postAgg = aggregate(post);
      const verdict = classifyOutcome(preAgg, postAgg, goalByCampaign.get(row.campaign_id) ?? null);
      outcome = verdict.outcome;
      postMetrics = metricRows.length
        ? buildPostMetrics(subject, preAgg, postAgg, verdict, COMPARE_WINDOW_DAYS)
        : { subject_type: subject.type, subject_id: subject.id, reason: "no_metrics" };
    }

    const { error: updErr } = await adminClient
      .from("decision_log")
      .update({ outcome, post_metrics: postMetrics, measured_at: now.toISOString() })
      .eq("id", row.id);
    if (updErr) console.error("[measureActionOutcomes] update", updErr.message);
    else measured += 1;
  }

  return { measured, deferred };
}

/**
 * The committed cost per result for each campaign these moves belong to.
 *
 * ⚠️ TWO HOPS, BECAUSE `decision_log.campaign_id` IS THE META ID AND THE PLAN IS KEYED ON THE
 * ENTITY ROW. campaigns.meta_campaign_id → campaigns.id → campaign_plans.campaign_entity_id.
 * Matching a Meta id straight against a plan would quietly find nothing and grade every move
 * with no goal, which is exactly the silence this change exists to end.
 *
 * ⚠️ BEST-EFFORT, AND A MISS IS A NULL RATHER THAN A SKIP. An imported campaign has no plan and
 * a plan built before commitments existed has no goal. Those moves still get their direction
 * verdict; they simply have no gap to score against.
 */
async function readGoalsByCampaign(adminClient, userId, due) {
  const metaIds = [...new Set(due.map((d) => d.row.campaign_id).filter(Boolean))];
  const out = new Map();
  if (!metaIds.length) return out;

  const { data: campaigns } = await adminClient
    .from("campaigns")
    .select("id, meta_campaign_id")
    .eq("user_id", userId)
    .in("meta_campaign_id", metaIds);
  if (!campaigns?.length) return out;

  const byEntity = new Map(campaigns.map((c) => [c.id, c.meta_campaign_id]));
  const { data: plans } = await adminClient
    .from("campaign_plans")
    .select("campaign_entity_id, plan_data")
    .eq("user_id", userId)
    .in("campaign_entity_id", [...byEntity.keys()]);

  for (const plan of plans || []) {
    const goal = plan?.plan_data?.commitment?.goal_cost_per_result_cents;
    const metaId = byEntity.get(plan.campaign_entity_id);
    if (metaId && typeof goal === "number" && Number.isFinite(goal) && goal > 0) out.set(metaId, goal);
  }
  return out;
}
