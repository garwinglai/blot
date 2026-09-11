/**
 * What the build records on the strategy document.
 *
 * ## ⚠️ THE BUILD IS WHERE EVERYTHING RECONCILES, SO NOTHING MAY BE LEFT STALE
 *
 * The offer and the economics are written together here, and that pairing is the whole
 * reason this function exists rather than two calls at the call site.
 *
 * By the time the build has emitted a plan, the offer has ALREADY been folded into the
 * economics — applyOfferToEconomics runs inside both the budget cascade and the brief,
 * through one shared helper, so the plan's break-even is the offer-adjusted one. Writing
 * the offer here with the ordinary cascade would mark the economics stale at the exact
 * moment they became the most current numbers in the system, and the owner would be
 * told to re-check a figure that had just been recomputed for them.
 *
 * So the offer write narrows its edge to nothing, and the economics are written fresh
 * from the plan in the same breath. Both current, nothing flagged, no contradiction.
 *
 * ⚠️ AND THE ORDER MATTERS. Economics AFTER offer: if the offer's own write were allowed
 * to cascade it would knock over the economics this function is about to write, and the
 * document would end up holding a stale flag on a value written microseconds later.
 */

import { persistStrategyField, persistStrategyNarrative } from "./persistStrategy";
import { SOURCE, STATUS, normalizeOffer, normalizeEconomics } from "./strategyShape";

/**
 * Map the emitted plan's economics into the field's one shape.
 *
 * Break-even is derived here rather than read, because plan_data carries the target CPA
 * (break-even less the contribution buffer) and not break-even itself. Deriving it from
 * revenue-per-order × margin uses the SAME two numbers the plan used, so it cannot
 * disagree with the brief.
 */
export function economicsFromPlan(planData) {
  const e = planData?.economics;
  if (!e || typeof e !== "object") return null;
  const revenue = Number.isFinite(e.revenue_per_order_cents) ? e.revenue_per_order_cents : null;
  const margin = Number.isFinite(e.margin_percent) ? e.margin_percent : null;
  const breakEven = (revenue > 0 && margin > 0) ? Math.round(revenue * (margin / 100)) : null;
  return normalizeEconomics({
    revenue_per_order_cents: revenue,
    margin_pct: margin,
    break_even_cents: breakEven,
    target_cpa_cents: e.target_cpa_cents,
    projected_cpa_cents: e.expected_cpa_cents,
    engine: "plan",
  });
}

/**
 * The strategist's own words for why this campaign is shaped the way it is.
 *
 * ⚠️ NOT REGENERATED, NOT PARAPHRASED — LIFTED. Both of these are written by the
 * strategy choice on every build and already billed for. `restraint_reasons` reaches
 * the plan brief; `bet` reaches nothing the owner can see, which means a paragraph of
 * genuine strategic reasoning is produced and thrown away on every campaign. Asking a
 * second model to explain the first one's decision would be a different answer wearing
 * the same face.
 */
export function narrativeFromPlan(planData) {
  const choice = planData?.proposed_plan_meta?.choice || null;
  const bet = typeof choice?.bet === "string" && choice.bet.trim() ? choice.bet.trim() : null;
  const raw = Array.isArray(planData?.restraint_reasons) ? planData.restraint_reasons : [];
  const restraints = raw
    .map((r) => ({
      not_doing: typeof r?.not_doing === "string" ? r.not_doing.trim() : null,
      reason: typeof r?.reason === "string" ? r.reason.trim() : null,
    }))
    .filter((r) => r.not_doing && r.reason);
  return { bet, restraints };
}

/**
 * Record the offer, the economics, and the reasoning the built plan actually ran with.
 *
 * Best-effort by contract: this runs AFTER the plan is persisted and the creatives are
 * seeded, so a failure here must never fail a build the owner has already paid for.
 * Returns what it managed to write rather than throwing.
 *
 * @param {Object} args
 * @param {*} args.offer        the structured offer from the build args, or null
 * @param {Object} args.planData the emitted plan
 */
export async function recordBuiltPlan({
  supabase, userId, conversationId, conversation, productId, offer, planData,
}) {
  if (!productId) return { recorded: false, skipped: "no_product" };
  const wrote = [];

  /**
   * ⚠️ THE OFFER IS SETTLED BY THE BUILD ITSELF. "Build it" is the owner approving the
   * whole plan, the offer included — the picture gate already proved they read what was
   * in it. Recording it as merely proposed here would have the next conversation
   * re-propose an offer that is live on Meta.
   */
  const offerRes = await persistStrategyField({
    supabase, userId, conversationId, conversation,
    productId, name: "offer", value: normalizeOffer(offer),
    status: STATUS.SETTLED, source: SOURCE.OWNER_AGREED,
    // See the header: the plan's economics already carry this offer.
    invalidates: [],
  }).catch(() => ({ persisted: false }));
  if (offerRes.persisted) wrote.push("offer");

  const economics = economicsFromPlan(planData);
  if (economics) {
    const econRes = await persistStrategyField({
      supabase, userId, conversationId, conversation,
      productId, name: "economics", value: economics,
      // Computed by the plan engine, so never put in the owner's mouth.
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
    }).catch(() => ({ persisted: false }));
    if (econRes.persisted) wrote.push("economics");
  }

  // The reasoning, lifted from what the strategist already wrote. Document-level, so it
  // rides alongside the fields rather than pretending to be one of them.
  const narrative = narrativeFromPlan(planData);
  if (narrative.bet || narrative.restraints.length) {
    const narrRes = await persistStrategyNarrative({
      supabase, userId, conversationId, conversation, productId, ...narrative,
    }).catch(() => ({ persisted: false }));
    if (narrRes.persisted) wrote.push("reasoning");
  }

  return { recorded: wrote.length > 0, wrote };
}
