/**
 * buildPlanSummary — curate the analysis-relevant slice of a Blot-built plan.
 *
 * A campaign's `plan_data` carries 70+ keys, most of it push.js plumbing. For the analyzer we
 * want the strategy the campaign LAUNCHED on and the plan's TWO numbers (planGoal.js):
 *
 *   - goal_cost_per_result_cents (+ goal_roas on sales) — what Blot aimed for and told the owner.
 *                             The bar the read grades against. From the commitment only.
 *   - expected_cost_per_result_cents — what the budget was expected to buy at. The realism check.
 *   - side_check            — break-even per result, only when a margin (sales) or the owner's close
 *                             rate or lead value (leads) prices it. Never the grade.
 *   - decision_notes        — the risks Blot FLAGGED at launch (profitability gap, thin pixel,
 *                             substituted optimization event). The read checks whether they came true.
 *   - the thesis            — objective, budget, product, geo, audience, angle — the bet's shape.
 *
 * Handles both the live v5 shape (llmPlanToPlanData: CPA at top level, ad sets under campaigns[],
 * risks in decision_notes) and legacy v4 (CPA under economics, top-level ad_sets, audit.entries).
 *
 * Returns null for a plan with no real content, and only Blot's own thread for a campaign built
 * outside Blot.
 */
import { formatGeoSummary } from "@/lib/ads/plan/helpers/geoSummary";
import { readLivingState } from "@/lib/ads/plan/livingState";
import { isImportedPlan } from "@/services/analysis/importedPlan";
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
   * ⚠️ UNIT TRAP: `lead_close_rate` is stored as a RATIO (normalizeFactValue turns 25 into 0.25),
   * and `resultValueLevers` takes a PERCENT. Passing 0.25 straight through is accepted by its 0-100
   * guard and silently prices a lead a hundredfold low.
   */
  // ⚠️ THE PRODUCT FIRST (2026-11-03). analyzeCampaign folds the close rate and what a customer is
  // worth, saved on the product, into ownerFacts with scope "product"; the ledger's answers only
  // decide a campaign with no product. plan_data.close_rate_pct / retained_periods were never
  // written by anything and are no longer read.
  const factRate = num(ownerFacts?.lead_close_rate?.value);
  const savedValue = num(ownerFacts?.customer_value_cents?.value);
  const factPeriods = savedValue > 0 ? null : num(ownerFacts?.retained_periods?.value);
  const closeRatePct = factRate > 0 ? factRate * 100 : null;
  // A saved value already is the whole stay, so it is one "period" worth all of it.
  const periods = savedValue > 0 ? 1 : factPeriods > 0 ? factPeriods : null;
  const sourceOf = (f) => (f?.scope === "product" ? "saved_on_product" : "owner_answered_in_analysis");
  const levers = resultValueLevers({
    goalCostPerResultCents: c?.goal_cost_per_result_cents ?? null,
    pricePerSaleCents: savedValue > 0 ? savedValue : pf.price_cents ?? pf.aov_cents ?? null,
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
    close_rate_source: factRate > 0 ? sourceOf(ownerFacts.lead_close_rate) : null,
    periods_source: savedValue > 0 ? "saved_on_product" : factPeriods > 0 ? "owner_answered_in_analysis" : null,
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

/**
 * The goal the owner set on a campaign built outside Blot, from the goal card (a durable fact), or
 * null until they set one. `basis` says what it rests on: Blot's suggestion (and Blot's reason for
 * it) when they accepted the number Blot proposed, or their own number when they typed another.
 */
function ownerGoal(ownerFacts) {
  const f = ownerFacts?.goal_cost_per_result_cents;
  if (!(f?.value > 0)) return null;
  const acceptedBlots = f.suggested != null && Math.round(f.suggested * 100) === Math.round(f.value);
  return {
    cost_per_result_cents: f.value,
    basis: acceptedBlots ? "blot_suggestion_accepted" : "owner_stated",
    ...(acceptedBlots && f.why ? { why: f.why } : {}),
    set_at: f.at,
  };
}

export function buildPlanSummary(pd, ownerFacts = null) {
  // A campaign built outside Blot: its plan is only Blot's memory (importedPlan), so the read gets
  // its own thread and nothing that reads as a strategy or a bar Blot set.
  if (isImportedPlan(pd)) return { built_outside_blot: true, goal: ownerGoal(ownerFacts), living_state: readLivingState(pd) };
  // Every real plan has an objective. No objective = not a plan (a stub).
  if (!pd || !pd.objective) return null;
  const adSets = collectAdSets(pd);
  const audience = adSets.length ? adSets.map(readAdSet).filter(Boolean) : null;

  // THE BAR: the commitment's two numbers and the side check, and nothing else. The pipeline's
  // own target, break-even and projection are not handed over: each was a rival bar.
  const c = readCommitment(pd);
  const bar = {
    goal_cost_per_result_cents: c?.goal_cost_per_result_cents ?? null,
    goal_roas: c?.goal_roas ?? null,
    goal_cost_basis: c?.goal_cost_basis ?? null,
    goal_realistic: c?.goal_realistic ?? null,
    expected_cost_per_result_cents: c?.expected_cost_per_result_cents ?? null,
    expected_roas: c?.expected_roas ?? null,
    expected_basis: c?.expected_basis ?? null,
    side_check: c?.side_check
      ?? (c?.break_even_per_result_cents ? { break_even_per_result_cents: c.break_even_per_result_cents } : null),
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
 * The call Blot made at launch: the goal and the expected cost, and what the window buys at each.
 * Null when the plan carries no commitment (built before one existed, or imported).
 */
function readForecast(pd) {
  const c = readCommitment(pd);
  if (!c) return null;
  // Both numbers, each with what the window buys at it, so the read scores its own call against
  // the goal and explains a miss against what was expected.
  return {
    goal_cost_per_result_cents: c.goal_cost_per_result_cents,
    goal_roas: c.goal_roas ?? null,
    goal_cost_basis: c.goal_cost_basis ?? null,
    goal_cost_why: c.goal_cost_why ?? null,
    goal_results_over_window: c.goal_results_over_window ?? null,
    goal_realistic: c.goal_realistic ?? null,
    expected_cost_per_result_cents: c.expected_cost_per_result_cents ?? null,
    expected_results_over_window: c.expected_results_over_window ?? null,
    window_days: c.duration_days ?? null,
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
