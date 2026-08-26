/**
 * buildMonitorSnapshot — the CHEAP read the daily monitor evaluates against (P8).
 *
 * The monitor is a tripwire, not an analyst: it reads ALREADY-SYNCED data
 * (campaign_metrics_daily, populated daily by the sync-metrics cron) plus the
 * plan's economics — NO fresh Meta call, NO LLM. It produces a MonitorSnapshot
 * (see watchConditions.js) that evaluateWatchTriggers reads. The expensive fresh
 * read (gatherFacts + the LLM), including learning-phase state, happens only when
 * the user opens Analyze after a notification.
 *
 * Result counting is objective-aware, matching how the plan's bar was set:
 *   SALES / LEADS → conversions ; TRAFFIC → link clicks. Engagement / awareness
 * have no cleanly-comparable per-unit result here, so their result fields stay
 * null (those plans lean on the dormant + fatigue triggers, never a false CPA one).
 */

import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";

// Whether this objective has a per-unit "result" we can price from synced daily
// rows. Only these get a result_cost / result-volume read.
function tracksResults(key) {
  return key === "SALES" || key === "LEADS" || key === "TRAFFIC";
}

function rowResults(key, row) {
  if (key === "TRAFFIC") return row.link_clicks ?? row.clicks ?? 0;
  return row.conversions ?? 0; // SALES / LEADS
}

const MS_DAY = 86400000;
const dayMs = (d) => new Date(`${d}T00:00:00Z`).getTime();

/**
 * Is the core ledger behind the funnel table for this campaign?
 *
 * campaign_metrics_daily and campaign_funnel_daily are written by the SAME cron pass
 * from the SAME Meta fetch, so under normal operation their freshest date matches. If
 * the funnel has a day the ledger doesn't, the ledger write failed or was skipped —
 * its missing rows mean "we didn't look", not "the campaign didn't spend".
 *
 * That distinction is not recoverable from the ledger alone: the table has no
 * per-bucket sync timestamp (created_at survives an upsert untouched), and Meta omits
 * zero-delivery days entirely, so absence is the only encoding of "no spend". This is
 * the cheapest corroborating signal available without a schema change.
 *
 * Fails OPEN (returns false) on a query error — a monitor that can't check should
 * behave as it did before, not go permanently silent.
 */
async function isLedgerBehindFunnel(adminClient, { userId, campaignId, ledgerMaxDate }) {
  const { data, error } = await adminClient
    .from("campaign_funnel_daily")
    .select("date")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .order("date", { ascending: false })
    .limit(1);

  if (error || !Array.isArray(data) || data.length === 0) return false;
  return data[0].date > ledgerMaxDate;
}

/**
 * @param {Object} adminClient - service-role supabase client
 * @param {{
 *   userId: string, campaignId: string, objective: string|null,
 *   wentLiveAt?: string|null,      // campaigns.went_live_at
 *   now?: Date,
 * }} args
 * @returns {Promise<import("@/lib/ads/plan/watchConditions").MonitorSnapshot | null>}
 *   null when there are no synced metrics yet (nothing to monitor).
 */
export async function buildMonitorSnapshot(adminClient, { userId, campaignId, objective, wentLiveAt = null, now = new Date() }) {
  const { data: rows, error } = await adminClient
    .from("campaign_metrics_daily")
    .select("date, spend_cents, conversions, clicks, link_clicks, impressions, frequency")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .order("date", { ascending: true });

  if (error || !Array.isArray(rows) || rows.length === 0) return null;

  // Normalize across eras so a legacy "Lead Generation" / imported "LEAD_GENERATION"
  // objective still counts conversions as results (not falls through to null).
  const key = normalizeToBlotObjective(objective);
  const track = tracksResults(key);
  const nowMs = now.getTime();
  const within7d = (d) => nowMs - dayMs(d) <= 7 * MS_DAY;

  let spendLifetime = 0;
  let spend7d = 0;
  let resultsLifetime = 0;
  let results7d = 0;
  let lastSpendDate = null;

  for (const r of rows) {
    const spend = r.spend_cents || 0;
    const res = track ? rowResults(key, r) : 0;
    spendLifetime += spend;
    resultsLifetime += res;
    if (within7d(r.date)) {
      spend7d += spend;
      results7d += res;
    }
    if (spend > 0) lastSpendDate = r.date;
  }

  // Recent frequency = avg of the last up-to-3 delivering days (fatigue signal).
  const recentFreq = [];
  for (let i = rows.length - 1; i >= 0 && recentFreq.length < 3; i--) {
    if ((rows[i].spend_cents || 0) > 0 && rows[i].frequency != null) recentFreq.push(rows[i].frequency);
  }
  const frequencyRecent = recentFreq.length
    ? recentFreq.reduce((a, b) => a + b, 0) / recentFreq.length
    : null;

  const daysRunning = wentLiveAt
    ? Math.max(0, Math.floor((nowMs - new Date(wentLiveAt).getTime()) / MS_DAY))
    : Math.max(0, Math.floor((nowMs - dayMs(rows[0].date)) / MS_DAY));
  const daysSinceDelivery = lastSpendDate
    ? Math.max(0, Math.floor((nowMs - dayMs(lastSpendDate)) / MS_DAY))
    : null;
  // Age of the freshest synced row — the sweep skips ancient data so it never
  // alarms on a campaign whose metrics stopped flowing weeks ago (concluded, or a
  // long-dead sync). Meta writes no row for a zero-spend day, so this equals
  // days_since_delivery for a stopped campaign; the sweep's threshold is well
  // past the 2-day dormant alarm, which has already notified once by then.
  const dataAgeDays = Math.max(0, Math.floor((nowMs - dayMs(rows[rows.length - 1].date)) / MS_DAY));

  const resultCost7d = track && results7d > 0 ? Math.round(spend7d / results7d) : null;

  // Anomaly windows — cost per result over the last 3 DELIVERING days (recent) vs
  // the 7 delivering days before that (baseline). Comparing the campaign to its
  // OWN recent baseline catches a sudden spike without needing an external
  // benchmark. Only meaningful for objectives with a per-unit result.
  const delivering = track ? rows.filter((r) => (r.spend_cents || 0) > 0) : [];
  const windowCost = (win) => {
    let s = 0;
    let n = 0;
    for (const r of win) {
      s += r.spend_cents || 0;
      n += rowResults(key, r);
    }
    return { cost: n > 0 ? Math.round(s / n) : null, results: n };
  };
  const recentWin = delivering.slice(-3);
  const baselineWin = delivering.slice(-10, -3); // the 7 before the recent 3
  const recent = windowCost(recentWin);
  const baseline = windowCost(baselineWin);

  // "No row for a date" is NOT the same fact as "zero delivery on that date", and
  // this table cannot tell them apart — it has no per-bucket sync timestamp, and an
  // upsert leaves created_at untouched. So corroborate against campaign_funnel_daily,
  // which is written by the same cron pass from the same fetch: if the funnel knows
  // about a day the ledger doesn't, the ledger is behind and its silence means "we
  // didn't look", not "nothing ran". Withholding days_since_delivery (rather than
  // reporting a number we don't trust) makes the dormant trigger stand down via its
  // existing null guard, and leaves the deadline triggers untouched.
  const ledgerStale = await isLedgerBehindFunnel(adminClient, {
    userId, campaignId, ledgerMaxDate: rows[rows.length - 1].date,
  });

  return {
    campaign_state: ledgerStale
      ? "unknown"
      : daysSinceDelivery != null && daysSinceDelivery <= 1 ? "live" : "dormant",
    data_age_days: dataAgeDays,
    ledger_stale: ledgerStale,
    spend_cents_lifetime: spendLifetime,
    spend_cents_7d: spend7d,
    results_lifetime: track ? resultsLifetime : null,
    results_7d: track ? results7d : null,
    result_cost_cents_7d: resultCost7d,
    result_cost_cents_recent: recent.cost,
    result_cost_cents_baseline: baseline.cost,
    results_baseline: baseline.results,
    frequency_recent: frequencyRecent,
    days_running: daysRunning,
    days_since_delivery: ledgerStale ? null : daysSinceDelivery,
    conversions_sufficient: track ? resultsLifetime >= 10 : false,
  };
}

/**
 * Resolve the Meta campaign id for a plan. v4/imported plans denormalize it onto
 * campaign_plans.campaign_id; v5 pushed plans DON'T — they link via
 * campaign_entity_id → campaigns.meta_campaign_id. The monitor must read both or
 * it silently misses every v5 campaign (the ones that carry living_state).
 * Returns null when neither is set (an unlaunched plan).
 *
 * @param {{ campaign_id?: string|null }} plan
 * @param {{ meta_campaign_id?: string|null }|null} campaign - the joined campaigns row
 */
export function resolveMetaCampaignId(plan, campaign) {
  return plan?.campaign_id || campaign?.meta_campaign_id || null;
}

/**
 * Pull the watch-condition inputs off a persisted plan (same field resolution as
 * buildPlanSummary), so the monitor derives the SAME conditions the plan launched
 * on, updated with any economics the plan carries now.
 */
export function readPlanWatchInput(planData) {
  const pd = planData || {};
  const econ = pd.economics || {};
  // When a confirmed offer moved the economics, the break-even the campaign is
  // actually judged against is the POST-offer one — the discount comes straight
  // out of contribution, so a $99 order at 89% margin ($88 break-even) becomes
  // ~$68 after 20% off. The plan's top-level break_even_cpa_cents snapshots the
  // PRE-offer base, and the living_state watch-for prose already uses the
  // post-offer number, so the monitor must too — otherwise a discounted
  // campaign's cost-per-result trip fires the whole discount too late. Derive it
  // from the offer's own stored economics (the single source applyOfferToEconomics
  // produced): break-even CPA = after-offer AOV × after-offer margin.
  const offerEcon = pd.offer?.economics?.applied ? pd.offer.economics : null;
  const offerBreakEvenCents =
    offerEcon && offerEcon.aov_cents != null && offerEcon.margin_pct != null
      ? Math.round(offerEcon.aov_cents * (offerEcon.margin_pct / 100))
      : null;
  // Projected CPA for the deadline recommendation (extend vs let-run) — from the
  // plan's predictions, same math the retired check-campaign-deadlines cron used.
  const preds = pd.predictions || {};
  const projectedCpaCents =
    preds.projectedConversions > 0
      ? Math.round((preds.totalSpendCents || 0) / preds.projectedConversions)
      : (pd.expected_cpa_cents ?? econ.expected_cpa_cents ?? null);

  return {
    objective: pd.objective || null,
    breakEvenCpaCents: offerBreakEvenCents ?? pd.break_even_cpa_cents ?? econ.break_even_cpa_cents ?? null,
    expectedCostPerResultCents: pd.expected_cost_per_result_cents ?? econ.expected_cost_per_result_cents ?? null,
    projectedWeeklyResults: pd.projected_weekly_results ?? econ.projected_weekly_results ?? null,
    // Deadline + pacing inputs — end_date, projected CPA, and budget/duration, so
    // the seed and the monitor both derive the deadline + budget_pace conditions.
    endDate: pd.schedule?.end_date ?? null,
    projectedCpaCents,
    dailyBudgetCents: pd.daily_budget_cents ?? pd.budget_cents ?? econ.daily_budget_cents ?? null,
    durationDays: pd.schedule?.duration_days ?? pd.duration_days ?? null,
  };
}
