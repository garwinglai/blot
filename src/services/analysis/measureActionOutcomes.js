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
 */
export function classifyOutcome(preAgg, postAgg) {
  const preCpa = cpaCents(preAgg);
  const postCpa = cpaCents(postAgg);
  if (preAgg.conversions < MIN_CONVERSIONS || postAgg.conversions < MIN_CONVERSIONS || preCpa == null || postCpa == null) {
    return { outcome: "inconclusive", cpa_change_pct: null };
  }
  const changePct = Math.round(((postCpa - preCpa) / preCpa) * 100);
  let outcome = "flat";
  if (changePct <= -CPA_MATERIAL_PCT) outcome = "improved";
  else if (changePct >= CPA_MATERIAL_PCT) outcome = "worse";
  return { outcome, cpa_change_pct: changePct };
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
      const verdict = classifyOutcome(preAgg, postAgg);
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
