/**
 * The commitment — what Blot told the owner this campaign would do, carried onto the plan.
 *
 * ⚠️ THIS EXISTS BECAUSE THE THESIS DIED AT LAUNCH. `propose_strategy` records a complete
 * argument on the conversation: what one result should cost and what that rests on, the one
 * question the test is meant to answer, the window the owner signed up for, and how Blot said it
 * would run it. `toBuildInput` translates that into the plan pipeline's arguments — and carried
 * none of it. Every field below appeared nowhere outside `campaignFlow/`.
 *
 * What that cost, measured on live plan 2e25b242 (2026-09-21): FOUR costs per result on one
 * campaign, and the analyzer saw the three that were not the answer.
 *
 *   goal_cost_per_result_cents  $61.70  from this account's own delivery  ← the owner read this
 *   expected_cpa_cents          $94.12  WordStream category benchmark     ← the read grades this
 *   break_even_cpa_cents        $44.25  price x margin x close rate
 *   target_cpa_cents            $30.97  a fraction of gross margin
 *
 * So Blot graded its own forecast against a benchmark it had explicitly argued AGAINST using,
 * and "which reason to buy pulls harder" — the question the campaign was built to answer — was
 * never asked again.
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
export function buildCommitment({ strategy, math = null, nowIso = null, versionN = null } = {}) {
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
    goal_cost_basis: str(strategy.goal_cost_basis),
    goal_cost_why: str(strategy.goal_cost_why),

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

    // Break-even as the STRATEGY computed it. Deliberately alongside the plan's own
    // break_even_cpa_cents rather than replacing it: they are derived differently (the strategy
    // needs an owner-stated close rate and returns null without one; the plan substitutes a
    // benchmark rate), and a read that can see both can say which it is trusting.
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
    goal_cost_basis: str(c.goal_cost_basis),
    goal_cost_why: str(c.goal_cost_why),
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
    watch_plan: Array.isArray(c.watch_plan) ? c.watch_plan : [],
    fix_before_launch: Array.isArray(c.fix_before_launch) ? c.fix_before_launch : [],
    still_open: Array.isArray(c.still_open) ? c.still_open : [],
    recorded_at: str(c.recorded_at),
    // Present only when the strategy changed after launch, which is itself worth knowing.
    ...(Array.isArray(c.superseded) && c.superseded.length ? { superseded_count: c.superseded.length } : {}),
  };
}
