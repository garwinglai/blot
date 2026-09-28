/**
 * watchConditions — the SINGLE SOURCE OF TRUTH for a plan's decision points (P8).
 *
 * A "watch condition" is one decision point expressed in two registers at once:
 *   - the HUMAN half  (`watch` + `decision`): plain prose for the living_state
 *     thread the next analysis reads and the user sees.
 *   - the MACHINE half (`trigger`): a bounded, deterministic condition the daily
 *     monitor evaluates against synced metrics.
 *
 * Both come from ONE function (deriveWatchConditions), so the prose a user reads
 * and the condition the monitor fires on can never drift. The P7 seed maps these
 * to living_state.watching_for prose; the P8 monitor maps them to triggers.
 *
 * Detection is DETERMINISTIC (the north star): the monitor is a cheap tripwire
 * that reads already-synced data, decides nothing, and NOTIFIES. The expensive
 * judgment happens when the user opens Analyze. Triggers therefore reference only
 * fields the monitor can cheaply read (see MonitorSnapshot below) — never a fresh
 * Meta call, never an LLM.
 *
 * A condition may have `trigger: null` (prose-only, not monitorable — e.g. an
 * upper-funnel plan with no grounded cost estimate yet). The monitor skips those.
 */

import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { formatMoney } from "@/lib/utils/money";

const UPPER_FUNNEL = new Set(["TRAFFIC", "AWARENESS", "ENGAGEMENT"]);

/**
 * The cheap snapshot the monitor evaluates against — built from campaign_metrics_daily
 * + plan economics + campaigns.went_live_at. NO fresh Meta call, NO LLM. All fields
 * nullable (a young/dormant campaign may lack some); evaluators guard their own inputs.
 * Learning-phase state is intentionally NOT here: the cheap monitor can't read it
 * without a live call, and the real learning read happens in Analyze (gatherFacts).
 *
 * @typedef {Object} MonitorSnapshot
 * @property {"live"|"dormant"|"ended"|"unknown"} campaign_state  // "unknown" when ledger_stale
 * @property {number|null} spend_cents_lifetime
 * @property {number|null} spend_cents_7d
 * @property {number|null} results_lifetime      // objective-aware unified result count
 * @property {number|null} results_7d
 * @property {number|null} result_cost_cents_7d  // spend_7d / results_7d, null when 0 results
 * @property {number|null} frequency_recent      // avg frequency over recent days
 * @property {number|null} days_running          // since campaigns.went_live_at
 * @property {number|null} days_since_delivery   // days since the last day with spend; null when unknowable
 * @property {boolean} [ledger_stale]            // true when the ledger is behind the funnel table,
 *                                               // i.e. missing rows mean "we didn't look", not "no spend"
 * @property {boolean} conversions_sufficient    // results_lifetime >= 10 (economics-trust gate)
 * @property {number|null} days_until_end        // plan end_date minus today (deadline watch)
 * @property {number|null} result_cost_cents_recent   // cost/result over the last ~3 delivering days (anomaly)
 * @property {number|null} result_cost_cents_baseline // cost/result over the ~7 days before that (anomaly baseline)
 * @property {number|null} results_baseline           // results in the baseline window (anomaly volume guard)
 */

// Trigger types evaluated from the PLAN + calendar alone (no synced metrics) —
// the sweep evaluates these even for a campaign with no metrics rows yet. Every
// other trigger reads metrics off the snapshot and is skipped when data is absent
// or stale. Keeping the split explicit is what lets one engine own both.
export const PLAN_BASIS_TRIGGERS = new Set(["deadline_approaching"]);

// Plain-money for a watch string / message. Break-even is usually double digits
// (whole dollars read cleaner); a cost-per-result can be sub-dollar (a 45¢ click),
// so keep cents there. Never renders "$0" for a real sub-dollar cost.
/**
 * ⚠️ EXACT, NOT ROUNDED. This value is both displayed and used as a decision
 * threshold ("raise the budget under $X") — rounding it would make the display
 * disagree with the strategy page's own number, and would silently shift the
 * threshold. formatMoney drops trailing zeros on its own, so a whole amount
 * still reads as "$84", not "$84.00".
 */
function money(cents) {
  if (cents == null || !Number.isFinite(cents)) return null;
  return formatMoney(cents);
}

// A universal alarm on every plan: the campaign stops delivering. Catches a
// paused/broken/out-of-budget campaign regardless of objective.
function dormantCondition() {
  return {
    key: "dormant",
    watch: "The campaign stops delivering (spend drops to zero)",
    decision: "check the budget, schedule, and Meta account status",
    trigger: { type: "dormant", value: 2 },
  };
}

// The deadline recommendation Blot pre-commits: extend when the CPA is pacing
// comfortably under break-even, let it run out when it's well over, else "open
// and decide". Same heuristic the old check-campaign-deadlines cron carried,
// folded in so the deadline is one more thing the living plan watches. Static
// from plan economics — the live perf-aware call still happens in Analyze.
/**
 * ⚠️ A BARE VERB PHRASE, LIKE EVERY OTHER `decision`. The strategy page renders
 * every decision as "Blot will {decision}", so a branch that opens with its own
 * subject (e.g. "Blot leans toward...") reads as "Blot will Blot leans toward
 * ...". `decision` must complete that sentence.
 */
function deadlineDecision({ projectedCpaCents, breakEvenCpaCents }) {
  if (!projectedCpaCents || !breakEvenCpaCents) {
    return "open the campaign to review performance and decide whether to extend, refresh creatives, or let it end";
  }
  if (projectedCpaCents <= breakEvenCpaCents * 0.8) {
    return "lean toward extending, because the cost per result is pacing well under break-even. Open the campaign to confirm and set a new end date";
  }
  if (projectedCpaCents >= breakEvenCpaCents * 1.2) {
    return "lean toward letting it run out and iterating on creative or audience. Open the campaign to plan the next test";
  }
  return "open the campaign to review performance and decide whether to extend or let it end";
}

// Universal conditions that apply to EVERY objective, appended to the objective-
// specific set. dormant always; the rest only when the plan carries the inputs
// they need (an end date, a budget+duration to pace against).
function universalConditions({ endDate, projectedCpaCents, breakEvenCpaCents, dailyBudgetCents, durationDays }) {
  const conditions = [];

  // Deadline — the campaign is one day from its scheduled end. Plan-basis
  // (evaluated from the calendar, no metrics needed). Replaces the standalone
  // check-campaign-deadlines cron.
  if (endDate) {
    conditions.push({
      key: "deadline_approaching",
      watch: "The campaign reaches its scheduled end date",
      decision: deadlineDecision({ projectedCpaCents, breakEvenCpaCents }),
      trigger: { type: "deadline_approaching", value: 1 },
    });
  }

  // Budget pacing — spend is running ahead of the planned daily pace, so the
  // budget is on track to exhaust before the end date (usually a raised daily
  // budget or hot lifetime pacing). Meta caps daily spend, so this rarely fires
  // unless something changed — which is exactly when it's worth surfacing.
  if (dailyBudgetCents > 0 && durationDays > 0) {
    conditions.push({
      key: "budget_pace",
      watch: "Spend runs ahead of the planned pace and the budget exhausts early",
      decision: "check whether the daily budget was raised, then lower it or extend the end date to hold the plan",
      trigger: { type: "pace_over_budget", daily_budget_cents: dailyBudgetCents, duration_days: durationDays, ratio: 1.25 },
    });

    // Budget under-delivery — Meta is spending well below the planned daily budget,
    // so the test starves and the read comes slower (or never). The most common
    // silent drift: the plan looks fine but only half the budget is actually spending.
    // Guarded past the first few ramp days and to a delivering campaign (a fully
    // stopped one is the dormant condition, not this).
    conditions.push({
      key: "budget_underdelivery",
      watch: "Meta spends well under the planned daily budget and the test starves",
      decision: "check the bid, the audience size, and whether the budget is too high for this audience, then widen targeting or right-size the budget so the test actually spends",
      trigger: { type: "pace_under_budget", daily_budget_cents: dailyBudgetCents, duration_days: durationDays, ratio: 0.5, min_days: 4 },
    });
  }

  // Anomaly — cost per result jumps sharply against the campaign's own recent
  // baseline (a spike, not a slow drift the cost bar already catches). Self-
  // referential so it needs no external benchmark and works on any objective
  // with a per-unit result.
  conditions.push({
    key: "metric_anomaly",
    watch: "Cost per result spikes well above the campaign's recent baseline",
    // No em dash: every `decision` renders in the UI, and CLAUDE.md bars them there.
    decision: "open the campaign, because a sudden jump usually means the auction, the audience, or the creative shifted",
    trigger: { type: "metric_anomaly", ratio: 1.5 },
  });

  conditions.push(dormantCondition());
  return conditions;
}

function conversionConditions(input) {
  const { breakEvenCpaCents, goalCostPerResultCents = null, expectedCostPerResultCents = null, resultNoun = "sale" } = input;
  const conditions = [];
  /**
   * ⚠️ THE BAR IS THE PROFIT LINE WHEN WE HAVE ONE AND THE PLAN'S GOAL WHEN WE DO NOT, and the
   * prose says which. Blot no longer guesses a close rate or a lifetime value (owner's rule,
   * 2026-09-21 — see valuePerResult.js), so on a LEADS plan where nobody has said what share of
   * leads close there IS no per-lead break-even and this used to emit NOTHING: the Monitoring
   * page and the living_state seed simply lost their cost row on the campaigns that need it most.
   *
   * The guessed bar was worse than losing the row. A cited close rate priced a lead at $11.06, so
   * this told the owner to "reassess, the economics are not clearing, fix the funnel or kill it"
   * above $11.06 — on a campaign whose own plan expected a lead to cost $94.12. Every honest
   * result would have read as a failure.
   *
   * Without one, the alarm is the EXPECTED cost: above what the market was expected to charge means
   * the campaign is off its plan, NOT that it is provably losing money. Not the goal: the goal is
   * set better than the market on purpose, so a campaign sitting between the two is on plan and
   * an alarm there would fire on every healthy campaign. A plan from before the two numbers
   * existed has only its goal, and keeps it.
   */
  const bar = money(breakEvenCpaCents) ? breakEvenCpaCents : expectedCostPerResultCents || goalCostPerResultCents;
  const againstBreakEven = !!money(breakEvenCpaCents);
  const barLabel = money(bar);
  if (barLabel) {
    conditions.push({
      key: "break_even",
      watch: againstBreakEven
        ? `Cost per ${resultNoun} settles above the ${barLabel} break-even for 2+ days, once there are enough ${resultNoun}s to trust the read`
        : `Cost per ${resultNoun} settles above the ${barLabel} ${expectedCostPerResultCents ? "expected cost" : "goal"} for 2+ days, once there are enough ${resultNoun}s to trust the read`,
      // No em dash: this string renders in the UI, and CLAUDE.md bars them there.
      decision: againstBreakEven
        ? "reassess, because the economics are not clearing. Fix the funnel or kill it"
        : `reassess, because this is costing more than planned. Tell Blot what share of ${resultNoun}s become paying customers and it can say whether that is still profitable`,
      // Above the bar. Gated on conversion volume (~10) so early noise can't trip it —
      // the significance gate stands in for "past learning".
      trigger: { type: "cost_per_result_above", value: bar, require_significance: true },
    });
  }
  conditions.push({
    key: "no_conversions",
    watch: `Spend keeps adding up with no ${resultNoun}s`,
    decision: "check the pixel is firing and the landing page converts before spending more",
    // Zero results after ~3 of whatever the bar is (min $50) is a real breakage signal, not
    // just early noise. ⚠️ Without the goal fallback a leads plan dropped to the bare $50
    // floor, which on a $94.12 goal calls breakage before one lead was even due.
    trigger: { type: "no_results_after_spend", value: Math.max(Math.round((bar || 0) * 3), 5000) },
  });
  conditions.push(...universalConditions(input));
  return conditions;
}

function upperFunnelConditions(input) {
  const { expectedCostPerResultCents, projectedWeeklyResults } = input;
  const conditions = [];
  const cpr = money(expectedCostPerResultCents);
  conditions.push(cpr
    ? {
        key: "cost_per_result",
        watch: `Cost per result settles above ${cpr} once delivery stabilizes`,
        decision: "reassess targeting or creative, because the reach is getting expensive",
        // No learning phase on upper-funnel; no conversion-volume gate either.
        trigger: { type: "cost_per_result_above", value: expectedCostPerResultCents, require_significance: false },
      }
    : {
        key: "cost_per_result",
        watch: "Cost per result settles higher than the launch estimate once delivery stabilizes",
        decision: "reassess targeting or creative, because this run sets the baseline",
        // No grounded estimate yet → prose-only, nothing for the monitor to fire on.
        trigger: null,
      });
  if (Number.isFinite(projectedWeeklyResults) && projectedWeeklyResults > 0) {
    conditions.push({
      key: "weekly_volume",
      watch: `Weekly results run well under the ~${Number(projectedWeeklyResults).toLocaleString()} projected`,
      decision: "widen the audience or raise the budget to hit the volume",
      trigger: { type: "weekly_results_below", value: Math.round(projectedWeeklyResults * 0.5) },
    });
  }
  conditions.push({
    key: "fatigue",
    watch: "Frequency climbs while results stay flat (creative fatigue)",
    decision: "refresh the creative",
    trigger: { type: "frequency_above", value: 3 },
  });
  conditions.push(...universalConditions(input));
  return conditions;
}

/**
 * Derive the plan's watch conditions from its bar. Single source for the P7 seed
 * (prose) and the P8 monitor (triggers). Returns [] when the objective is unknown.
 *
 * @param {{ objective: string|null, breakEvenCpaCents?: number|null,
 *   expectedCostPerResultCents?: number|null, projectedWeeklyResults?: number|null,
 *   endDate?: string|null, projectedCpaCents?: number|null,
 *   dailyBudgetCents?: number|null, durationDays?: number|null }} input
 * @returns {Array<{ key: string, watch: string, decision: string, trigger: Object|null }>}
 */
export function deriveWatchConditions({
  objective = null,
  breakEvenCpaCents = null,
  goalCostPerResultCents = null,
  expectedCostPerResultCents = null,
  projectedWeeklyResults = null,
  endDate = null,
  projectedCpaCents = null,
  dailyBudgetCents = null,
  durationDays = null,
} = {}) {
  // Normalize across eras (Blot short / Meta ODAX / legacy enum / display label)
  // so a legacy "Lead Generation" plan buckets as conversion, not unknown.
  const blot = normalizeToBlotObjective(objective);
  if (!blot) return [];
  const input = {
    breakEvenCpaCents, goalCostPerResultCents, expectedCostPerResultCents, projectedWeeklyResults,
    endDate, projectedCpaCents, dailyBudgetCents, durationDays,
    // ⚠️ WHAT ONE RESULT IS CALLED. Getting this wrong shows a LEADS plan's
    // per-lead break-even as "cost per sale" — and the prose reaches the owner
    // twice, on the strategy page and in living_state.watching_for, so it has
    // to say the right noun both times.
    resultNoun: blot === "LEADS" ? "lead" : blot === "APP_PROMOTION" ? "install" : "sale",
  };
  return UPPER_FUNNEL.has(blot)
    ? upperFunnelConditions(input)
    : conversionConditions(input);
}

// Per-trigger deterministic evaluators. Each reads only MonitorSnapshot fields,
// guards its own inputs (a null metric => not tripped, never a throw), and returns
// { tripped, observed, message }. `message` is the plain "why" for the notification.
const EVALUATORS = {
  cost_per_result_above: (t, s) => {
    if (s.result_cost_cents_7d == null) return { tripped: false };
    if (t.require_significance && !s.conversions_sufficient) return { tripped: false };
    const tripped = s.result_cost_cents_7d > t.value;
    return {
      tripped,
      observed: s.result_cost_cents_7d,
      message: `Cost per result is ${money(s.result_cost_cents_7d)}, above the ${money(t.value)} bar.`,
    };
  },
  no_results_after_spend: (t, s) => {
    const spend = s.spend_cents_lifetime || 0;
    const tripped = (s.results_lifetime || 0) === 0 && spend >= t.value;
    return { tripped, observed: spend, message: `Spent ${money(spend)} with no results yet.` };
  },
  frequency_above: (t, s) => {
    if (s.frequency_recent == null) return { tripped: false };
    const tripped = s.frequency_recent >= t.value;
    return { tripped, observed: s.frequency_recent, message: `Frequency is ${s.frequency_recent.toFixed(1)}, the audience may be fatiguing.` };
  },
  weekly_results_below: (t, s) => {
    const days = Number(s.days_running);
    if (s.results_7d == null || !Number.isFinite(days) || days < 7) return { tripped: false };
    const tripped = s.results_7d < t.value;
    return { tripped, observed: s.results_7d, message: `Only ${s.results_7d} results this week, under the ~${t.value} pace expected.` };
  },
  dormant: (t, s) => {
    if (s.days_since_delivery == null) return { tripped: false };
    const tripped = s.days_since_delivery >= t.value;
    return { tripped, observed: s.days_since_delivery, message: `No delivery in ${s.days_since_delivery} days.` };
  },
  // Plan-basis: the campaign is within `value` days of its scheduled end. Reads
  // days_until_end (plan end_date minus today), not metrics — fires even before
  // any delivery. days_until_end can be 0 (ends today) or negative (already past,
  // pending sync); both are "at/after the deadline".
  deadline_approaching: (t, s) => {
    if (s.days_until_end == null) return { tripped: false };
    const tripped = s.days_until_end <= t.value;
    const when = s.days_until_end <= 0 ? "today" : s.days_until_end === 1 ? "tomorrow" : `in ${s.days_until_end} days`;
    return { tripped, observed: s.days_until_end, message: `This campaign is scheduled to end ${when}.` };
  },
  // Spend is running ahead of the planned daily pace. expected-by-now = daily
  // budget x days elapsed (capped at the planned duration); trip when actual
  // lifetime spend runs `ratio`x past that. Guarded to day 3+ so early delivery
  // spikes don't false-alarm.
  pace_over_budget: (t, s) => {
    const days = Number(s.days_running);
    if (!Number.isFinite(days) || days < 3 || s.spend_cents_lifetime == null) return { tripped: false };
    const elapsed = Math.min(days, t.duration_days || days);
    const expected = (t.daily_budget_cents || 0) * elapsed;
    if (expected <= 0) return { tripped: false };
    const tripped = s.spend_cents_lifetime > expected * (t.ratio || 1.25);
    const aheadPct = Math.round(((s.spend_cents_lifetime - expected) / expected) * 100);
    return { tripped, observed: s.spend_cents_lifetime, message: `Spend is ${money(s.spend_cents_lifetime)}, about ${aheadPct}% ahead of the planned pace.` };
  },
  // Spend is running BELOW the planned daily pace — Meta is under-delivering the
  // budget. Mirror of pace_over_budget: expected-by-now = daily budget x days
  // elapsed; trip when actual lifetime spend is under `ratio`x that. Only for a
  // campaign that IS delivering (spend_7d > 0) so a fully stopped one stays the
  // dormant condition, and guarded past the ramp days so early low delivery
  // (Meta warming up) doesn't false-alarm.
  pace_under_budget: (t, s) => {
    const days = Number(s.days_running);
    const minDays = t.min_days || 4;
    // Only a campaign delivering RIGHT NOW: a fresh spend gap (days_since_delivery > 1) means
    // it's paused/broken (the dormant condition's job), not under-delivering — and its trailing
    // 7-day spend hasn't zeroed yet, which would otherwise false-trip this.
    if (!Number.isFinite(days) || days < minDays || s.spend_cents_lifetime == null
        || !(s.spend_cents_7d > 0) || (s.days_since_delivery != null && s.days_since_delivery > 1)) {
      return { tripped: false };
    }
    // Meta under-delivers by design during the learning ramp, so exclude the first few days
    // from the expected baseline — otherwise a normally-ramping campaign trips on day 4-5.
    const rampGrace = t.ramp_grace_days ?? 3;
    const elapsed = Math.min(days, t.duration_days || days);
    const effectiveDays = Math.max(0, elapsed - rampGrace);
    const expected = (t.daily_budget_cents || 0) * effectiveDays;
    if (expected <= 0) return { tripped: false };
    const tripped = s.spend_cents_lifetime < expected * (t.ratio || 0.5);
    const behindPct = Math.round(((expected - s.spend_cents_lifetime) / expected) * 100);
    return { tripped, observed: s.spend_cents_lifetime, message: `Spend is ${money(s.spend_cents_lifetime)}, about ${behindPct}% under the planned pace for this budget.` };
  },
  // Cost per result spiked against the campaign's own recent baseline. Needs both
  // a recent read and a baseline with real volume, so it can't fire on a single
  // noisy day or a cold start.
  metric_anomaly: (t, s) => {
    if (s.result_cost_cents_recent == null || s.result_cost_cents_baseline == null) return { tripped: false };
    if (!s.result_cost_cents_baseline || (s.results_baseline || 0) < 5) return { tripped: false };
    const tripped = s.result_cost_cents_recent > s.result_cost_cents_baseline * (t.ratio || 1.5);
    const jump = Math.round((s.result_cost_cents_recent / s.result_cost_cents_baseline - 1) * 100);
    return {
      tripped,
      observed: s.result_cost_cents_recent,
      message: `Cost per result is ${money(s.result_cost_cents_recent)}, up ${jump}% from a ${money(s.result_cost_cents_baseline)} baseline.`,
    };
  },
};

/**
 * Evaluate a plan's watch conditions against a MonitorSnapshot. Pure + deterministic.
 * Only conditions with a trigger are evaluated; a tripped one carries its `message`
 * (the deterministic "why") and its `decision` (the pre-committed next step) so the
 * notification can read like a pointer, not an order.
 *
 * ⚠️ NOTHING IN THE PRODUCT CALLS THIS TODAY, AND THAT IS NOT AN OVERSIGHT TO TIDY AWAY.
 * Its only caller was `/api/cron/monitor-campaign-plans`, deleted in the 2026-09 cleanup when
 * monitoring became the owner's own Scheduler. So no watch condition is evaluated
 * deterministically anywhere: `deriveWatchConditions` is read for its PROSE (the plan page's
 * Monitoring table, and `seedLivingState`'s opening watch-list), and the judgment about whether
 * a condition has tripped is made by the analyzer's LLM from the fact sheet instead.
 *
 * It is kept rather than deleted because the scheduled read is the obvious next home for it —
 * a daily agent that knows which watch-plan stretch it is in wants exactly these evaluators,
 * guards included (the day-3 ramp allowance on pacing, the significance requirement on cost,
 * the null-metric-is-not-a-trip rule). Rebuilding that from scratch would reintroduce the bugs
 * each guard was added for. Until then: do not read a `trigger` on a condition as evidence that
 * something is watching it, and do not write copy that promises one.
 *
 * @param {Array} conditions - from deriveWatchConditions
 * @param {MonitorSnapshot} snapshot
 * @returns {Array<{ key, tripped: true, observed, message, decision }>}
 */
export function evaluateWatchTriggers(conditions, snapshot) {
  if (!Array.isArray(conditions) || !snapshot) return [];
  const tripped = [];
  for (const c of conditions) {
    if (!c?.trigger?.type) continue;
    const evaluate = EVALUATORS[c.trigger.type];
    if (!evaluate) continue;
    const res = evaluate(c.trigger, snapshot);
    if (res?.tripped) {
      tripped.push({ key: c.key, tripped: true, observed: res.observed ?? null, message: res.message, decision: c.decision });
    }
  }
  return tripped;
}

/**
 * Split conditions into PLAN-basis (evaluated from the calendar, fire even with
 * no metrics — e.g. deadline) and METRIC-basis (need the synced snapshot). The
 * monitor sweep evaluates the two against different snapshots so a metrics-free
 * plan still gets its deadline watch. Keeps the deadline in one engine without
 * forcing it through the metrics read.
 */
export function partitionConditions(conditions) {
  const plan = [];
  const metric = [];
  for (const c of conditions || []) {
    if (c?.trigger?.type && PLAN_BASIS_TRIGGERS.has(c.trigger.type)) plan.push(c);
    else metric.push(c);
  }
  return { plan, metric };
}

/**
 * Whole days from today (in UTC) to a plan's YYYY-MM-DD end_date. Positive =
 * future, 0 = ends today, negative = already past. Null when no/invalid date.
 */
export function daysUntilEnd(endDate, now = new Date()) {
  if (!endDate) return null;
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(end)) return null;
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((end - today) / 86400000);
}

// Exposed for the seed + tests.
export { money as _formatWatchMoney };
