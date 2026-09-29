/**
 * The commitment — what Blot told the owner this campaign would do, carried onto the plan.
 *
 * ⚠️ THIS EXISTS BECAUSE THE THESIS DIED AT LAUNCH. `propose_strategy` records a complete
 * argument on the conversation: what one result should cost and what that rests on, the one
 * question the test is meant to answer, the window the owner signed up for, and how Blot said it
 * would run it. `toBuildInput` translates that into the plan pipeline's arguments — and carried
 * none of it. Every field below appeared nowhere outside `campaignFlow/`.
 *
 * ⚠️ IT CARRIES THE CAMPAIGN'S TWO NUMBERS, and they live nowhere else (planGoal.js):
 *
 *   expected_cost_per_result_cents  what the budget realistically buys; every volume is sized on it
 *   goal_cost_per_result_cents      what Blot aims for and grades against (goal_roas on SALES)
 *
 * There used to be six costs per result on one campaign and the report drew the wrong one as the
 * goal. Break-even from a close rate or LTV rides along as `side_check`, never a bar.
 *
 * ⚠️ IT IS IMMUTABLE BY INTENT. A commitment you can edit is not one: the whole value is that a
 * read months later grades against what was actually promised, so nothing here is reconciled,
 * drift-corrected or recomputed. A changed strategy writes a NEW commitment with a bumped
 * `version_n` and keeps the old one in `superseded`. Compare `living_state`, which is the exact
 * opposite — evolving state, replaced every read.
 *
 * ⚠️ NOTHING HERE IS COMPUTED. Every number is copied from the strategy the owner agreed or from
 * `computeStrategyMath`, which already derived it at the goal. A commitment that recalculated
 * anything could disagree with the document the owner read, which is the bug this fixes.
 *
 * Pure. The caller persists (mirrors `pinPlanPixel` and `applyLivingStateUpdate`).
 */

import { projectResultsAtGoal, resultsPerCost } from "@/lib/ads/business/projectResultsAtGoal";
import { formatGeoSummary } from "@/lib/ads/plan/helpers/geoSummary";
import { planAudienceMode } from "@/lib/ads/plan/planTargeting";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";

export const COMMITMENT_VERSION = 1;

/** How many watch-plan stretches and triggers to carry. Generous; a guard, not a shape. */
const MAX_STRETCHES = 8;
const MAX_TRIGGERS = 6;
const MAX_OPEN_ITEMS = 8;

const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
const pos = (v) => (Number.isFinite(v) && v > 0 ? v : null);
const int = (v) => (Number.isFinite(v) ? Math.round(v) : null);

/**
 * Build the commitment from the strategy Blot recorded and the math it was priced with.
 *
 * @param {Object} args
 * @param {Object} args.strategy - the current `strategyInputSchema` object
 * @param {Object} [args.math]   - `computeStrategyMath` output for that strategy
 * @param {string} [args.nowIso] - caller supplies, keeps this pure
 * @param {number} [args.versionN] - the strategy record's version number
 * @returns {Object|null} the commitment, or null when there is no goal to commit to
 */
export function buildCommitment({ strategy, math = null, nowIso = null, versionN = null, builtSettings = null } = {}) {
  if (!strategy) return null;
  const goal = pos(strategy.goal_cost_per_result_cents);
  // No goal means nothing to hold the campaign to, and an empty commitment would read to every
  // consumer as "a commitment exists and says nothing" — worse than its absence.
  if (!goal) return null;

  const plan = strategy.test_plan || {};
  return {
    version: COMMITMENT_VERSION,
    version_n: int(versionN),
    recorded_at: str(nowIso),

    // WHAT ONE RESULT SHOULD COST, and what that rests on. `goal_cost_basis` is the load-bearing
    // half: a goal from this account's own delivery is a different claim from a category
    // estimate, and a read that cannot tell them apart cannot say whether a miss is news.
    goal_cost_per_result_cents: goal,
    goal_roas: pos(math?.goal_roas),
    goal_cost_basis: str(strategy.goal_cost_basis),
    goal_cost_why: str(strategy.goal_cost_why),
    goal_results_over_window: int(math?.goal_results_over_window),
    expected_cost_per_result_cents: pos(math?.expected_cost_cents ?? strategy.expected_cost_per_result_cents),
    expected_roas: pos(math?.expected_roas),
    expected_basis: str(math?.plan_goal?.expected?.basis),
    // The market's range around the expected cost, so a surface can show a range, not a point.
    expected_range: math?.plan_goal?.expected?.range || null,
    // When the goal aims at break-even below what the market has shown, the market's good end.
    goal_realistic: realisticOf(math?.plan_goal?.goal?.realistic),
    side_check: math?.plan_goal?.side_check || null,

    // WHAT THE TEST IS FOR. `question` is the sentence the owner agreed the campaign would
    // answer; the rest is what answering it takes, so a read can say "answered", "not yet", or
    // "this window was never going to answer it" rather than only reporting cost.
    test: {
      question: str(plan.question),
      compares: str(plan.compares),
      sides_compared: int(math?.sides_compared),
      results_per_side_expected: int(math?.results_per_side),
      results_to_call: int(math?.min_results_per_ad),
    },

    // THE WINDOW THE OWNER SIGNED UP FOR — a comfort horizon, never an end date and never when
    // calls land (see project_watch_window_and_plan). Carried so a read can pro-rate against
    // where in the window it sits instead of against a full run.
    duration_days: int(strategy.duration_days),
    duration_why: str(strategy.duration_why),
    expected_results_over_window: int(math?.results_over_window),

    // Break-even per result, only when the owner gave what prices it (close rate, lead value).
    // The side check's figure, kept flat because the prompt and review step already read it here.
    break_even_per_result_cents: pos(math?.break_even_per_result_cents),

    // HOW BLOT SAID IT WOULD RUN IT, stretch by stretch. Read by nothing yet — the scheduled
    // read is the first thing that could follow it.
    watch_plan: Array.isArray(strategy.watch_plan)
      ? strategy.watch_plan.slice(0, MAX_STRETCHES).map((s) => ({
        stretch: str(s?.stretch),
        watch: str(s?.watch),
        triggers: Array.isArray(s?.triggers)
          ? s.triggers.slice(0, MAX_TRIGGERS).map((t) => ({
            kind: str(t?.kind), condition: str(t?.condition), action: str(t?.action),
          })).filter((t) => t.condition)
          : [],
      })).filter((s) => s.stretch || s.watch)
      : [],

    /**
     * THE SETTINGS THIS PROMISE WAS SIZED ON.
     *
     * ⚠️ WITHOUT THESE THE COMMITMENT IS UNFALSIFIABLE IN THE OTHER DIRECTION. "About 24 leads
     * this month" was true at $50 a day over 30 days; on a campaign the owner has since halved
     * in Ads Manager it is a promise about a campaign nobody is running, and a read that grades
     * against it indicts the owner for their own decision. Recording what the number was sized on
     * is what lets the next read say "at $25 a day that is about 12, not 24" instead.
     */
    settings: builtSettings || {
      daily_budget_cents: pos(strategy.daily_budget_cents),
      duration_days: int(strategy.duration_days),
      ad_count: int(math?.ad_count),
      angle_count: int(math?.angle_count),
      objective: str(strategy.objective),
      geo_scope: null,
      offer_type: strategy.offer ? str(strategy.offer.type) : null,
      audience_mode: str(strategy.audience?.mode),
    },

    // WHAT THE CAMPAIGN LAUNCHED WITHOUT. `flagged_risks` on the plan is the pipeline's version
    // of this; these are the owner's own unresolved items, in the words they were shown.
    fix_before_launch: Array.isArray(strategy.fix_before_launch)
      ? strategy.fix_before_launch.slice(0, MAX_OPEN_ITEMS)
        .map((f) => ({ problem: str(f?.problem), fix: str(f?.fix) })).filter((f) => f.problem)
      : [],
    still_open: Array.isArray(strategy.still_open)
      ? strategy.still_open.slice(0, MAX_OPEN_ITEMS)
        .map((s) => ({ missing: str(s?.missing), changes: str(s?.changes) })).filter((s) => s.missing)
      : [],
  };
}

/** The realistic goal, or null: a cost the market has shown, and where it came from. */
function realisticOf(r) {
  if (!pos(r?.cost_per_result_cents)) return null;
  return {
    cost_per_result_cents: r.cost_per_result_cents,
    roas: pos(r.roas),
    basis: str(r.basis),
    why: str(r.why),
    results_over_window: int(r.results_over_window),
  };
}

/**
 * Fold a commitment onto plan_data without disturbing anything else.
 *
 * A second commitment does not overwrite the first — it supersedes it, and the previous one is
 * kept so a read of a campaign whose strategy changed mid-flight can still see what it was
 * originally held to. Returns the SAME reference on a no-op, so a caller can skip the write.
 */
export function withCommitment(planData, commitment) {
  if (!commitment) return planData || {};
  const pd = planData || {};
  const prev = pd.commitment && typeof pd.commitment === "object" ? pd.commitment : null;
  // Same goal, same question, same window → nothing changed, so do not churn the row or grow
  // the superseded chain on a rebuild of the same strategy.
  if (prev
    && prev.goal_cost_per_result_cents === commitment.goal_cost_per_result_cents
    && prev.test?.question === commitment.test?.question
    && prev.duration_days === commitment.duration_days) return pd;
  const superseded = [...(Array.isArray(prev?.superseded) ? prev.superseded : [])];
  if (prev) {
    const { superseded: _drop, ...bare } = prev;
    superseded.push(bare);
  }
  return { ...pd, commitment: { ...commitment, ...(superseded.length ? { superseded: superseded.slice(-3) } : {}) } };
}

/**
 * Read the commitment off a plan, or null.
 *
 * Tolerant on purpose: every plan built before this existed has none, and a read must degrade to
 * "Blot never wrote down what this was for" rather than throwing or inventing a bar.
 */
export function readCommitment(planData) {
  const c = planData?.commitment;
  if (!c || typeof c !== "object") return null;
  if (!pos(c.goal_cost_per_result_cents)) return null;
  return {
    goal_cost_per_result_cents: c.goal_cost_per_result_cents,
    goal_roas: pos(c.goal_roas),
    goal_cost_basis: str(c.goal_cost_basis),
    goal_cost_why: str(c.goal_cost_why),
    goal_results_over_window: int(c.goal_results_over_window),
    // Commitments written before the two numbers existed have no expected cost; null, never the goal.
    expected_cost_per_result_cents: pos(c.expected_cost_per_result_cents),
    expected_roas: pos(c.expected_roas),
    expected_basis: str(c.expected_basis),
    expected_range: c.expected_range?.low > 0 && c.expected_range?.high > 0 ? { low: c.expected_range.low, high: c.expected_range.high } : null,
    goal_realistic: realisticOf(c.goal_realistic),
    side_check: c.side_check && typeof c.side_check === "object" ? c.side_check : null,
    test: {
      question: str(c.test?.question),
      compares: str(c.test?.compares),
      sides_compared: int(c.test?.sides_compared),
      results_per_side_expected: int(c.test?.results_per_side_expected),
      results_to_call: int(c.test?.results_to_call),
    },
    duration_days: int(c.duration_days),
    duration_why: str(c.duration_why),
    expected_results_over_window: int(c.expected_results_over_window),
    break_even_per_result_cents: pos(c.break_even_per_result_cents),
    settings: c.settings && typeof c.settings === "object" ? c.settings : null,
    watch_plan: Array.isArray(c.watch_plan) ? c.watch_plan : [],
    fix_before_launch: Array.isArray(c.fix_before_launch) ? c.fix_before_launch : [],
    still_open: Array.isArray(c.still_open) ? c.still_open : [],
    recorded_at: str(c.recorded_at),
    // Present only when the strategy changed after launch, which is itself worth knowing.
    ...(Array.isArray(c.superseded) && c.superseded.length ? { superseded_count: c.superseded.length } : {}),
  };
}

/**
 * Settings that change what a result can COST, not just how many the budget buys.
 *
 * ⚠️ THE DISTINCTION IS THE WHOLE POINT. Halving the budget does not make a lead cheaper — cost
 * per result is a market price — so the goal stands and only the volume it buys is re-derived.
 * But a campaign that switched from leads to sales is buying a different event, and one that went
 * from a 20-mile radius to nationwide, or turned an offer on, or swapped Advantage+ for bound
 * interests, is buying from a different market at a different price. There the goal's EVIDENCE
 * may no longer hold, and that is a judgment about what the account now knows — Blot's at read
 * time, never a rule here.
 */
const BASIS_FIELDS = ["objective", "geo_scope", "offer_type", "audience_mode"];
const VOLUME_FIELDS = ["daily_budget_cents", "duration_days", "ad_count", "angle_count"];

/**
 * What the commitment means under the settings the campaign is ACTUALLY running on now.
 *
 * ⚠️ IT DOES NOT MOVE THE GOAL, AND IT NEVER WRITES ANYTHING. The bar stays exactly where Blot
 * put it, because a bar that drifts with the data is one Blot can never miss — and grading its
 * own call out loud is the thing that earns an owner's trust. What this re-derives is the half
 * that was always DERIVED from the goal: how many results the window buys, whether each ad or
 * angle reaches a call. Those were arithmetic about a budget, and when the budget changes the
 * arithmetic is simply out of date.
 *
 * A NEW commitment version is minted only when Blot deliberately re-plans WITH the owner. Someone
 * halving the budget in Ads Manager is not Blot making a new promise; it is a fact the next read
 * has to account for, which is exactly what this returns.
 *
 * @param {Object|null} commitment - from readCommitment
 * @param {Object|null} current    - today's settings, same keys as commitment.settings
 * @returns {Object|null} null when there is nothing recorded to compare against
 */
export function repriceCommitment(commitment, current) {
  if (!commitment?.goal_cost_per_result_cents) return null;
  const was = commitment.settings || null;
  const now = current || {};

  const changed = [];
  if (was) {
    for (const field of [...VOLUME_FIELDS, ...BASIS_FIELDS]) {
      const from = was[field] ?? null;
      const to = now[field] ?? null;
      // An unknown CURRENT value is not a change. Reading "we could not tell" as "it moved to
      // nothing" would cry wolf on every plan shape that stores a field somewhere else.
      if (to == null || from == null || from === to) continue;
      changed.push({ field, from, to, moves: BASIS_FIELDS.includes(field) ? "the goal's basis" : "how much data the window buys" });
    }
  }

  const sides = commitment.test?.sides_compared
    || (commitment.test?.compares === "angles" ? now.angle_count : commitment.test?.compares === "ads" ? now.ad_count : 1)
    || 1;
  // Volume is sized on what a result is EXPECTED to cost, as it was at the plan. A commitment from
  // before the two numbers existed sized on its goal, so it keeps doing that.
  const at = projectResultsAtGoal({
    dailyBudgetCents: now.daily_budget_cents,
    durationDays: now.duration_days,
    goalCostCents: commitment.expected_cost_per_result_cents || commitment.goal_cost_per_result_cents,
    adCount: now.ad_count || 1,
    sides,
    resultsPer: resultsPerCost(commitment.settings?.objective || now.objective),
  });

  const basisMoved = changed.filter((c) => BASIS_FIELDS.includes(c.field));
  return {
    changed,
    // Present only when something moved, so its existence is the finding rather than a field
    // every read has to check for emptiness.
    ...(changed.length ? {
      at_current_settings: {
        results_over_window: at.over_window,
        results_per_side: at.per_side,
        each_side_callable: at.each_side_callable,
        window_prices_one: at.window_prices_one,
        // What the plan said, beside what it says now, so the read never has to subtract.
        was_results_over_window: commitment.expected_results_over_window ?? null,
        was_results_per_side: commitment.test?.results_per_side_expected ?? null,
      },
    } : {}),
    // ⚠️ A FLAG, NOT A VERDICT. It says the evidence the goal rested on may not describe this
    // campaign any more; whether it still holds is Blot's call from what the account now shows.
    ...(basisMoved.length ? {
      goal_basis_may_not_hold: basisMoved.map((c) => c.field),
      goal_cost_basis: commitment.goal_cost_basis || null,
    } : {}),
  };
}

/**
 * Today's settings, read off the plan the pipeline keeps in step with live Meta.
 *
 * ⚠️ BOTH SIDES OF THE COMPARISON COME FROM HERE. `buildCommitment` records its baseline by
 * calling this on the plan it just built, rather than off the strategy object — because the
 * pipeline sizes some of these itself and can land on a different ad count than the strategy
 * proposed. That disagreement is real and `build_campaign` already says so out loud, but it is a
 * BUILD inconsistency, not a change since launch. Baselining off the strategy made every read
 * report "ad_count 2 → 4" for ever on a campaign nobody had touched — the exact cry-wolf failure
 * `planDrift.js` was written to avoid.
 *
 * Geo and audience are read through the shared accessors rather than by guessing keys: plan_data
 * stores geo as machine shapes and the audience mode per ad set, and a wrong key silently reads
 * null, which this treats as "cannot tell" and so hides real drift for ever.
 */
export function currentSettings(planData, { adCount = null, angleCount = null } = {}) {
  const pd = planData || {};
  return {
    daily_budget_cents: pos(pd.daily_budget_cents),
    duration_days: int(pd.schedule?.duration_days),
    ad_count: int(adCount),
    angle_count: int(angleCount),
    objective: str(normalizeToBlotObjective(pd.objective) || pd.objective),
    geo_scope: str(formatGeoSummary(pd)),
    offer_type: pd.offer ? str(pd.offer.type) : null,
    audience_mode: str(planAudienceMode(pd)),
  };
}
