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

const UPPER_FUNNEL = new Set(["TRAFFIC", "AWARENESS", "ENGAGEMENT"]);

/**
 * The cheap snapshot the monitor evaluates against — built from campaign_metrics_daily
 * + plan economics + the plan's synced _learningStatus + campaigns.went_live_at.
 * NO fresh Meta call, NO LLM. All fields nullable (a young/dormant campaign may
 * lack some); evaluators guard their own inputs.
 *
 * @typedef {Object} MonitorSnapshot
 * @property {"live"|"dormant"|"ended"} campaign_state
 * @property {number|null} spend_cents_lifetime
 * @property {number|null} spend_cents_7d
 * @property {number|null} results_lifetime      // objective-aware unified result count
 * @property {number|null} results_7d
 * @property {number|null} result_cost_cents_7d  // spend_7d / results_7d, null when 0 results
 * @property {number|null} frequency_recent      // avg frequency over recent days
 * @property {boolean} is_learning               // from plan_data._learningStatus === "LEARNING"
 * @property {number|null} days_running          // since campaigns.went_live_at
 * @property {number|null} days_since_delivery   // days since the last day with spend
 * @property {boolean} conversions_sufficient    // results_lifetime >= 10 (economics-trust gate)
 */

// Plain-money for a watch string / message. Break-even is usually double digits
// (whole dollars read cleaner); a cost-per-result can be sub-dollar (a 45¢ click),
// so keep cents there. Never renders "$0" for a real sub-dollar cost.
function money(cents) {
  if (cents == null || !Number.isFinite(cents)) return null;
  const d = cents / 100;
  return d >= 10 ? `$${Math.round(d)}` : `$${d.toFixed(2)}`;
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

function conversionConditions({ breakEvenCpaCents }) {
  const conditions = [
    {
      key: "learning_exit",
      watch: "Meta's learning phase hasn't cleared (~50 conversions) after the first week",
      decision: "hold the read — too early to judge; check the budget is pacing toward ~50 conversions a week",
      trigger: { type: "learning_not_cleared", min_days: 7 },
    },
  ];
  const be = money(breakEvenCpaCents);
  if (be) {
    conditions.push({
      key: "break_even",
      watch: `Cost per sale settles above the ${be} break-even for 2+ days once learning clears`,
      decision: "reassess — the economics aren't clearing; fix the funnel or kill it",
      // Above break-even = losing money. Only fires after learning clears (early
      // CPA is noise) and once there's enough conversion volume to trust it.
      trigger: { type: "cost_per_result_above", value: breakEvenCpaCents, after_learning_exit: true, require_significance: true },
    });
  }
  conditions.push({
    key: "no_conversions",
    watch: "Spend keeps adding up with no conversions",
    decision: "check the pixel is firing and the landing page converts before spending more",
    // Zero results after ~3 break-even CPAs of spend (min $50) is a real breakage
    // signal, not just early noise.
    trigger: { type: "no_results_after_spend", value: Math.max(Math.round((breakEvenCpaCents || 0) * 3), 5000) },
  });
  conditions.push(dormantCondition());
  return conditions;
}

function upperFunnelConditions({ expectedCostPerResultCents, projectedWeeklyResults }) {
  const conditions = [];
  const cpr = money(expectedCostPerResultCents);
  conditions.push(cpr
    ? {
        key: "cost_per_result",
        watch: `Cost per result settles above ${cpr} once delivery stabilizes`,
        decision: "reassess targeting or creative — the reach is getting expensive",
        // No learning phase on upper-funnel; no conversion-volume gate either.
        trigger: { type: "cost_per_result_above", value: expectedCostPerResultCents, require_significance: false },
      }
    : {
        key: "cost_per_result",
        watch: "Cost per result settles higher than the launch estimate once delivery stabilizes",
        decision: "reassess targeting or creative — this run sets the baseline",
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
  conditions.push(dormantCondition());
  return conditions;
}

/**
 * Derive the plan's watch conditions from its bar. Single source for the P7 seed
 * (prose) and the P8 monitor (triggers). Returns [] when the objective is unknown.
 *
 * @param {{ objective: string|null, breakEvenCpaCents?: number|null,
 *   expectedCostPerResultCents?: number|null, projectedWeeklyResults?: number|null }} input
 * @returns {Array<{ key: string, watch: string, decision: string, trigger: Object|null }>}
 */
export function deriveWatchConditions({
  objective = null,
  breakEvenCpaCents = null,
  expectedCostPerResultCents = null,
  projectedWeeklyResults = null,
} = {}) {
  // Normalize across eras (Blot short / Meta ODAX / legacy enum / display label)
  // so a legacy "Lead Generation" plan buckets as conversion, not unknown.
  const blot = normalizeToBlotObjective(objective);
  if (!blot) return [];
  return UPPER_FUNNEL.has(blot)
    ? upperFunnelConditions({ expectedCostPerResultCents, projectedWeeklyResults })
    : conversionConditions({ breakEvenCpaCents });
}

// Per-trigger deterministic evaluators. Each reads only MonitorSnapshot fields,
// guards its own inputs (a null metric => not tripped, never a throw), and returns
// { tripped, observed, message }. `message` is the plain "why" for the notification.
const EVALUATORS = {
  learning_not_cleared: (t, s) => {
    const days = Number(s.days_running);
    const tripped = s.is_learning === true && Number.isFinite(days) && days >= (t.min_days || 7);
    return { tripped, observed: s.days_running, message: `Still in Meta's learning phase after ${s.days_running} days.` };
  },
  cost_per_result_above: (t, s) => {
    if (s.result_cost_cents_7d == null) return { tripped: false };
    if (t.after_learning_exit && s.is_learning) return { tripped: false };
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
};

/**
 * Evaluate a plan's watch conditions against a MonitorSnapshot. Pure + deterministic.
 * Only conditions with a trigger are evaluated; a tripped one carries its `message`
 * (the deterministic "why") and its `decision` (the pre-committed next step) so the
 * notification can read like a pointer, not an order.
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

// Exposed for the seed + tests.
export { money as _formatWatchMoney };
