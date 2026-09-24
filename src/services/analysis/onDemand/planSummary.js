/**
 * buildPlanSummary — curate the analysis-relevant slice of a Blot-built plan.
 *
 * A campaign's `plan_data` carries 70+ keys, most of it push.js plumbing. For the analyzer we
 * want the strategy the campaign LAUNCHED on and — crucially — the numbers worth judging it
 * against. Persisted plans DO NOT carry point ROAS/conversion projections or rate bands (those
 * live at build time and are dropped by llmPlanToPlanData). What survives is CPA-centric and
 * already honest:
 *
 *   - break_even_cpa_cents  — the profit line, deterministic from price × margin. This is TRUTH,
 *                             not an estimate. It is the bar the read judges profit against.
 *   - target_cpa_cents      — a CEILING, not the goal: gross margin with a buffer taken off, so
 *                             the most a result can cost and still leave the planned profit. The goal
 *                             is commitment.goal_cost_per_result_cents. They are often far apart.
 *   - expected_cpa_cents    — the ONE projection, carried WITH its confidence + source. Not a
 *                             compounded fantasy; a single point tagged with how much to trust it
 *                             and where it came from (the owner's own number, past campaigns, or
 *                             cited research). The read weights it by that, never grades against it.
 *   - decision_notes        — the risks Blot FLAGGED at launch (profitability gap, thin pixel,
 *                             substituted optimization event). The read checks whether they came true.
 *   - the thesis            — objective, budget, product, geo, audience, angle — the bet's shape.
 *
 * Handles both the live v5 shape (llmPlanToPlanData: CPA at top level, ad sets under campaigns[],
 * risks in decision_notes) and legacy v4 (CPA under economics, top-level ad_sets, audit.entries).
 *
 * Returns null for imported campaigns (no plan) or a plan with no real content.
 */
import { formatGeoSummary } from "@/lib/ads/plan/helpers/geoSummary";
import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";
import { readLivingState } from "@/lib/ads/plan/livingState";
import { readCommitment, repriceCommitment, currentSettings } from "@/lib/ads/plan/planCommitment";
import { readOpenItems } from "@/lib/ads/plan/planOpenItems";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { resultValueLevers } from "@/lib/ads/business/resultValueLevers";
import { resultBasisFor } from "@/lib/ads/business/valuePerResult";
import { readCommitment as readCommitmentRaw } from "@/lib/ads/plan/planCommitment";

/**
 * The levers between what a result costs and whether it pays, solved from the plan.
 *
 * ⚠️ IT READS THE COMMITMENT'S GOAL, NOT `expected_cpa_cents`. The goal is what Blot committed to;
 * the expected CPA is the pipeline's category projection, and on a real plan the two were $32 apart.
 * Solving the value equation against the projection would answer a question nobody asked.
 */
/** A finite number, or null — a durable fact's value arrives off a JSON column. */
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

function readValueLevers(pd, ownerFacts = null) {
  const c = readCommitmentRaw(pd);
  const pf = pd?.product_focus || {};
  /**
   * ⚠️ THE ANSWER ARRIVES AFTER THE PLAN IS WRITTEN, SO THE PLAN CANNOT BE THE ONLY SOURCE.
   * Blot asks for the close rate and the retention at ANALYSIS time, once there is real data to ask
   * against, and the answer is stored as a durable fact on `analysis_ledger` — not back onto
   * plan_data. Reading only `pd` meant an owner could answer both questions and `value_levers` would
   * still report `known: false` on every later read, so the asking led nowhere. Verified on live
   * data 2026-09-21: every plan in the database has a null close rate at every path, and
   * `retained_periods` is written by nothing at all, so the fact is the ONLY route there has ever
   * been to a priced lead.
   *
   * The fact WINS over the plan's value: it is newer and it was given against real results, where
   * the plan's figure was given before launch.
   *
   * ⚠️ UNIT TRAP: `lead_close_rate` is stored as a RATIO (normalizeFactValue turns 25 into 0.25),
   * and `resultValueLevers` takes a PERCENT. Passing 0.25 straight through is accepted by its 0-100
   * guard and silently prices a lead a hundredfold low.
   */
  const factRate = num(ownerFacts?.lead_close_rate?.value);
  const factPeriods = num(ownerFacts?.retained_periods?.value);
  const closeRatePct = factRate > 0 ? factRate * 100 : (pd?.close_rate_pct ?? null);
  const periods = factPeriods > 0 ? factPeriods : (pd?.retained_periods ?? null);
  const levers = resultValueLevers({
    goalCostPerResultCents: c?.goal_cost_per_result_cents ?? null,
    pricePerSaleCents: pf.price_cents ?? pf.aov_cents ?? null,
    marginPct: pf.margin_percent ?? pf.margin_pct ?? null,
    // Owner-stated only, both of them — from the plan or from what they answered. Never borrowed.
    closeRatePct,
    periods,
    resultBasis: resultBasisFor(pd?.objective),
  });
  if (!levers) return null;
  // Where each half came from, so the read can credit the owner ("you told me on the 14th") rather
  // than quoting their own number back at them as if Blot worked it out.
  return {
    ...levers,
    close_rate_source: factRate > 0 ? "owner_answered_in_analysis" : pd?.close_rate_pct > 0 ? "owner_at_planning" : null,
    periods_source: factPeriods > 0 ? "owner_answered_in_analysis" : pd?.retained_periods > 0 ? "owner_at_planning" : null,
  };
}

/**
 * The commitment, plus what it means under the settings the campaign is running on TODAY.
 *
 * ⚠️ THE GOAL NEVER MOVES HERE. Only the volumes derived from it, which were arithmetic about a
 * budget and go stale the moment the budget does. `changed` is empty on a campaign still running
 * as planned, and `at_current_settings` is absent entirely — so its presence IS the finding, and
 * a read never has to check an empty object to know nothing happened.
 */
function withReprice(pd) {
  const c = readCommitment(pd);
  if (!c) return null;
  const { adCount, angleCount } = getAdAndAngleCounts(pd) || {};
  const reprice = repriceCommitment(c, currentSettings(pd, { adCount, angleCount }));
  /**
   * ⚠️ WHAT THE OWNER FIXED BEFORE LAUNCH, OR THE READ INDICTS THEM FOR IT. `fix_before_launch` is
   * immutable — it is what Blot said at the time — so an item the owner has since dealt with is
   * still sitting in that list, and a read told to "check whether each has been resolved" has
   * nothing to check it against. It would report a slow landing page the owner rebuilt three weeks
   * ago as something this campaign launched without. Present only when something was settled, so
   * its existence is the finding. See planOpenItems.
   */
  const handled = readOpenItems(pd).filter((r) => r.settled)
    .map((r) => ({ what: r.what, how: r.settled.how, at: r.settled.at }));
  return {
    ...c,
    ...(handled.length ? { handled_before_launch: handled } : {}),
    ...(reprice?.changed?.length ? { since_launch: reprice } : {}),
  };
}

export function buildPlanSummary(pd, ownerFacts = null) {
  // Every real plan has an objective. No objective = not a plan (imported campaign or a stub).
  if (!pd || !pd.objective) return null;
  const econ = pd.economics || {};

  const adSets = collectAdSets(pd);
  const audience = adSets.length ? adSets.map(readAdSet).filter(Boolean) : null;

  // The launch bar is objective-shaped. Conversion objectives (sales, leads)
  // are judged on cost per sale — break-even (truth) / target (goal) / expected
  // (projection). Upper-funnel objectives (traffic / engagement / awareness)
  // have NO sale, so those CPAs are null by design (see buildUpperFunnelPlan +
  // proposePlanDocument's isUpperFunnel gate). Their bar is cost per result,
  // which is often null until a test grounds it — that absence is honest
  // context: the read establishes the baseline instead of grading against a
  // number that was never set. Never emit a purchase CPA on an upper-funnel
  // plan; future Blot would judge reach against a sale bar.
  const upperFunnel = isUpperFunnelObjective(pd.objective);
  const unitEcon = pd.hypothesis?.expected_unit_economics || null;
  const bar = upperFunnel
    ? {
        break_even_cpa_cents: null,
        target_cpa_cents: null,
        expected_cpa_cents: null,
        expected_cpa_confidence: null,
        expected_cpa_source: null,
        // The upper-funnel bar: cost per click / engagement / reach, and the
        // volume it was projected to buy — carried WITH its confidence + source
        // (from the cited estimator) so the read can weight it, exactly like the
        // expected CPA. Top-level (llmPlanToPlanData's channel) is the source on
        // the live adaptive path; econ is the legacy/v4 fallback. Null when no
        // test has grounded a cost yet — the read treats that as "baseline TBD",
        // not a missing number.
        expected_cost_per_result_cents: pd.expected_cost_per_result_cents ?? econ.expected_cost_per_result_cents ?? null,
        expected_cost_per_result_confidence: pd.expected_cost_per_result_confidence ?? null,
        expected_cost_per_result_source: pd.expected_cost_per_result_source ?? null,
        projected_weekly_results: pd.projected_weekly_results ?? econ.projected_weekly_results ?? null,
      }
    : {
        /**
         * ⚠️ THE BAR IS PER RESULT, AND ON A LEAD CAMPAIGN THAT IS NOT PER SALE.
         * `break_even_cpa_cents` is price × margin — the profit line on a SALE.
         * Handed to the analyzer as the bar for cost-per-LEAD it is too generous
         * by exactly the close rate, which is how plan time and analysis time
         * ended up grading one campaign against two different numbers: the
         * analyzer's own computeEconomics already multiplies by the close rate
         * for a non-revenue objective, and then inherited a bar that had not.
         *
         * The hypothesis now resolves the per-result line at build (it knows the
         * objective and whatever the owner said about close rates), so prefer it
         * and fall back only for plans built before it existed.
         */
        break_even_cpa_cents: unitEcon?.break_even_per_result_cents
          ?? pd.break_even_cpa_cents ?? econ.break_even_cpa_cents ?? null,
        target_cpa_cents: pd.target_cpa_cents ?? econ.target_cpa_cents ?? null,
        expected_cpa_cents: pd.expected_cpa_cents ?? econ.expected_cpa_cents ?? null,
        expected_cpa_confidence: pd.expected_cpa_confidence ?? null,
        expected_cpa_source: pd.expected_cpa_source ?? null,
        // What ONE result of this campaign was priced at, and where that came
        // from — so the read can weigh a cited benchmark differently from a
        // number the owner gave, and say plainly when nobody has given one.
        value_per_result_cents: unitEcon?.value_per_result_cents ?? null,
        value_per_result_source: unitEcon?.value_per_result_source ?? null,
        result_basis: unitEcon?.result_basis ?? null,
      };

  return {
    built_at: pd.built_at || pd.audit?.created_at || null,
    /**
     * ⚠️ WHAT BLOT SAID WOULD HAPPEN. Until 2026-08-19 nothing carried the
     * forecast into the read, so Blot could project "around 8 leads at $87" and
     * never come back to say it got $140 and why. A strategist that never scores
     * its own call cannot learn from it, and neither can the owner.
     *
     * Volume and cost only. The projected REVENUE is deliberately absent: it is
     * the number that was wrong (leads priced as sales), and a read that grades
     * actual revenue against a forecast built on a unit error would repeat it.
     */
    forecast: readForecast(pd),

    /**
     * ⚠️ WHAT BLOT ACTUALLY COMMITTED TO — and until 2026-09-21 the read never saw it.
     * `commitment` carries the goal cost per result and the evidence it rests on, the one
     * question this test was built to answer, the window the owner signed up for, and the watch
     * plan. All of it used to die inside `campaignFlow`, so the analyzer graded the campaign
     * against `expected_cpa_cents` — a category benchmark Blot had explicitly argued AGAINST
     * using — and never asked whether the test's own question had been answered.
     *
     * Null on every campaign built before this existed, and on imported ones. That absence is
     * honest context, not a gap to paper over: the read says nobody wrote down what this campaign
     * was for, rather than inventing a bar.
     */
    commitment: withReprice(pd),

    /**
     * ⚠️ WHAT WOULD HAVE TO BE TRUE FOR A RESULT AT THIS COST TO PAY — and one of the answers is
     * "charge more", which Blot could not previously say. Present on a LEADS or INSTALL campaign
     * whose product carries a price and a margin. `known: false` means nobody has given a close rate
     * or a retention figure, and Blot no longer borrows one: `required_multiple` is then the whole
     * constraint in a single number, which is the honest thing to hand an owner instead of a
     * break-even built on two guesses.
     */
    value_levers: readValueLevers(pd, ownerFacts),
    objective: pd.objective,
    budget: budgetDisplay(pd),
    product: readProduct(pd.product_focus),
    geo: formatGeoSummary(pd),
    audience,
    angle: firstAngle(adSets),

    // THE OFFER (the deal) — a strategic lever the read can revisit ("creative
    // tests fine, the offer's the weak link" or "the discount is trimming margin
    // too hard to ever be profitable"). null when the campaign ran at full price.
    offer: readOffer(pd.offer),

    // THE LIVING STATE — the plan's evolving strategic thread (P7). What the last
    // analysis decided and what it was watching for, so THIS read builds on it
    // ("last time you were watching for CPA above break-even — did it happen?")
    // instead of re-deriving from a frozen launch snapshot. null on first analysis.
    living_state: readLivingState(pd),

    // THE BAR — what the read judges against, shaped by the objective (above).
    ...bar,

    // THE FLAGGED RISKS — concerns Blot raised at launch, for the read to check against reality.
    flagged_risks: Array.isArray(pd.decision_notes) && pd.decision_notes.length
      ? pd.decision_notes.map((n) => ({
          severity: n.severity || "info",
          title: n.title || "",
          detail: clip(n.detail, 400),
        }))
      : null,
  };
}

// Flatten ad sets from either shape: v5 nests them under campaigns[]; v4 keeps a top-level array.

/**
 * The volume and cost this plan was launched expecting.
 *
 * `verdict` carries "unknown" now as a real state — a campaign nobody could
 * price is not the same as one priced and found weak, and the read should say
 * which. Null when the plan carries no projection at all.
 */
function readForecast(pd) {
  const p = pd.predictions || null;
  const verdict = pd.hypothesis?.profitability_verdict?.state ?? null;
  const c = readCommitment(pd);
  if (!p && !verdict && !c) return null;
  return {
    /**
     * ⚠️ THE BAR TO GRADE AGAINST IS THE GOAL, AND IT LEADS THIS OBJECT ON PURPOSE. Everything
     * below it is the category projection — the number the plan pipeline computed, which on live
     * plan 2e25b242 was $94.12 from WordStream while Blot had committed to $61.70 from the
     * account's own delivery. Grading the campaign on the projection marks Blot correct for
     * missing a number it argued against, which is the opposite of owning a call.
     *
     * Null when the campaign carries no commitment (built before this existed, or imported), and
     * the projection below is then all there is to grade on — weighted by its own confidence.
     */
    goal_cost_per_result_cents: c?.goal_cost_per_result_cents ?? null,
    goal_cost_basis: c?.goal_cost_basis ?? null,
    goal_cost_why: c?.goal_cost_why ?? null,
    expected_results_over_window: c?.expected_results_over_window ?? null,
    window_days: c?.duration_days ?? null,

    projected_results: p?.projectedConversions ?? null,
    projected_cost_per_result_cents:
      p?.projectedConversions > 0 ? Math.round(p.totalSpendCents / p.projectedConversions) : null,
    projected_spend_cents: p?.totalSpendCents ?? null,
    verdict_at_launch: verdict,
    // Which benchmark set produced the numbers, so a read can say how much to
    // trust them rather than treating a cited estimate as a measurement.
    inputs_source: pd.predictions_inputs?.source ?? pd.metrics_source ?? null,
  };
}
function collectAdSets(pd) {
  if (Array.isArray(pd.campaigns) && pd.campaigns.length) {
    return pd.campaigns.flatMap((c) => (Array.isArray(c.ad_sets) ? c.ad_sets : []));
  }
  return Array.isArray(pd.ad_sets) ? pd.ad_sets : [];
}

// Compact one ad set to role + the dials that were set, so the read can judge audience fit.
function readAdSet(as) {
  if (!as) return null;
  const t = as.targeting || {};
  const min = t.age_min ?? t.age_range?.min ?? null;
  const max = t.age_max ?? t.age_range?.max ?? null;
  const countries = t.countries || t.geo_locations?.countries || null;
  const interests = Array.isArray(t.interests)
    ? t.interests.map((i) => i?.name || (typeof i === "string" ? i : null)).filter(Boolean).slice(0, 6)
    : [];
  return {
    role: as.role || as.audience_type || as.audience_role || null,
    age: min != null && max != null ? `${min}-${max}` : null,
    geo: countries && countries.length ? countries : null,
    ...(interests.length ? { interests } : {}),
  };
}

// The angle lives in the first ad set's creative brief now (angles decided at the creative phase).
function firstAngle(adSets) {
  for (const as of adSets) {
    const cb = as?.creative_brief;
    if (!cb) continue;
    if (typeof cb === "string" && cb.trim()) return cb.trim();
    if (typeof cb === "object" && typeof cb.angle === "string" && cb.angle.trim()) return cb.angle.trim();
  }
  return null;
}

// Compact the offer to what the read weighs: what it is, who it targets, and
// what it costs (the margin it trims, any order-size lift). Base_vs_effective
// comes from applyOfferToEconomics via composePrefilled. null when no deal.
function readOffer(offer) {
  if (!offer || !offer.description) return null;
  const econ = offer.economics && offer.economics.applied ? offer.economics : null;
  return {
    type: offer.type || null,
    description: offer.description,
    new_customer_only: !!offer.new_customer_only,
    base_margin_pct: econ?.base_margin_pct ?? null,
    effective_margin_pct: econ?.margin_pct ?? null,
    aov_delta_pct: econ?.aov_delta_pct ?? null,
  };
}

function readProduct(pf) {
  if (!pf || !pf.name) return null;
  return {
    name: pf.name,
    price_cents: pf.price_cents ?? pf.aov_cents ?? null,
    margin_percent: pf.margin_percent ?? pf.margin_pct ?? null,
    landing_url: pf.landing_url || pf.landing_page_url || pf.product_url || null,
  };
}

function budgetDisplay(pd) {
  if (typeof pd.budget_display === "string") return pd.budget_display;
  const cents = pd.daily_budget_cents ?? pd.budget_cents ?? econOf(pd).min_daily_budget_cents ?? null;
  if (!Number.isFinite(cents) || cents <= 0) return null;
  const dollars = Math.round(cents / 100);
  return pd.budget_period === "lifetime" ? `$${dollars} total` : `$${dollars}/day`;
}

function econOf(pd) {
  return pd.economics || {};
}

function clip(s, max) {
  if (typeof s !== "string") return null;
  const t = s.trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}
