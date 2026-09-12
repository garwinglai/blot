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

import { persistStrategyFields, persistStrategyNarrative } from "./persistStrategy";
import { SOURCE, STATUS, normalizeOffer, normalizeEconomics } from "./strategyShape";

/** Every ad set on the plan, whichever shape it arrived in. */
function adSetsOf(planData) {
  const fromCampaigns = (planData?.campaigns || []).flatMap((c) => c?.ad_sets || []);
  if (fromCampaigns.length) return fromCampaigns;
  return Array.isArray(planData?.ad_sets) ? planData.ad_sets : [];
}

/**
 * How the campaign is actually shaped — the decision the structure beat owns.
 *
 * ⚠️ READ OFF THE EMITTED PLAN, NOT THE INTENT THAT PRODUCED IT. The ad set count and
 * the budget split are decided by the plan engine and then adjusted by the guardrails,
 * so the only honest record of what this campaign IS comes from the plan that shipped.
 */
export function structureFromPlan(planData) {
  const adSets = adSetsOf(planData);
  if (!adSets.length) return null;
  return {
    ad_set_count: adSets.length,
    budget_type: planData?.budget_type || null,
    roles: adSets.map((a) => a?.role || null).filter(Boolean),
    budget_split_pct: adSets.map((a) => (Number.isFinite(a?.budget_split_pct) ? a.budget_split_pct : null)),
    ads_per_ad_set: Number.isFinite(adSets[0]?.ads_per_ad_set) ? adSets[0].ads_per_ad_set : null,
    optimization_event: planData?.optimization_event || adSets[0]?.optimization_event || null,
  };
}

/**
 * Where the ads will run, unioned across the ad sets.
 *
 * ⚠️ THE UNION, BECAUSE GEO IS ONE DECISION AND THE PLAN STORES IT PER AD SET. A
 * prospecting set and a retention set targeting the same country would otherwise record
 * two geos for one campaign, and the field's whole job is to be the single answer to
 * "where are we advertising".
 */
export function geoFromPlan(planData) {
  const countries = new Set();
  const regions = new Set();
  const cities = new Set();
  let custom = 0;
  for (const a of adSetsOf(planData)) {
    /**
     * ⚠️ FLAT FIRST, NESTED SECOND, AND READING ONLY THE NESTED ONE MEANT READING
     * NOTHING.
     *
     * adSetEditTransforms says the plan carries "BOTH the flat keys and the nested
     * geo_locations so the display readers + push" both work — but which one is present
     * depends on the path that wrote it. The BUILD emits flat: `targeting.countries`.
     * The schema doc's example shows the nested form, this was written against that
     * example, and so on 2026-09-12 a national US campaign recorded no geo at all while
     * `structure` written in the same breath came out fine.
     *
     * `completeness.js` already had the right idiom — `t.geo_locations || t` — and this
     * is the same union. Tested against the shape a real build produced, not the one the
     * docs describe.
     */
    const t = a?.targeting || {};
    const g = t.geo_locations || t;
    for (const c of g.countries || []) countries.add(c);
    for (const r of g.regions || []) regions.add(typeof r === "string" ? r : (r?.key || r?.name));
    for (const c of g.cities || []) cities.add(typeof c === "string" ? c : (c?.name || c?.key));
    custom += (g.custom_locations || []).length;
  }
  if (!countries.size && !regions.size && !cities.size && !custom) return null;
  return {
    countries: [...countries].filter(Boolean).sort(),
    regions: [...regions].filter(Boolean).sort(),
    cities: [...cities].filter(Boolean).sort(),
    custom_location_count: custom,
  };
}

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
   * ⚠️ ONE WRITE, AND THE ORDER IS NOW STRUCTURAL RATHER THAN A COMMENT.
   *
   * These used to be separate sequential calls, each doing its own fresh-read-write, and
   * the header above had to explain that economics must follow offer or the offer's
   * cascade would knock over the value written microseconds later. persistStrategyFields
   * orders a batch so nothing in it can invalidate anything else in it, so the rule is
   * enforced by the writer instead of remembered by the reader — and four round trips
   * become one, which also closes the window where a parallel write could land between
   * them.
   */
  const patches = [];

  /**
   * ⚠️ THE OFFER IS SETTLED BY THE BUILD ITSELF. "Build it" is the owner approving the
   * whole plan, the offer included — the picture gate already proved they read what was
   * in it. Recording it as merely proposed here would have the next conversation
   * re-propose an offer that is live on Meta.
   */
  patches.push({
    name: "offer",
    value: normalizeOffer(offer),
    status: STATUS.SETTLED,
    source: SOURCE.OWNER_AGREED,
    // See the header: the plan's economics already carry this offer.
    invalidates: [],
  });

  const economics = economicsFromPlan(planData);
  // Computed by the plan engine, so never put in the owner's mouth.
  if (economics) {
    patches.push({
      name: "economics", value: economics,
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
    });
  }

  /**
   * ⚠️ THE LAST TWO FIELDS THAT HAD NO WRITER AT ALL. `structure` was never projected by
   * the legacy adapter either — there was no old key holding it — so it has simply never
   * existed, and nothing downstream could tell a campaign shaped two-ad-sets-75/25 from
   * one nobody had shaped yet. `geo` was projected only from `campaign_geo_address`,
   * which is the local-business street address and says nothing about a plan targeting
   * three countries.
   *
   * Both are settled by the build because the build is where they are actually decided:
   * the plan engine picks the ad set count and the split, and the guardrails adjust
   * them, so the emitted plan is the only honest record of what shipped.
   */
  const structure = structureFromPlan(planData);
  if (structure) {
    patches.push({
      name: "structure", value: structure,
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
    });
  }

  const geo = geoFromPlan(planData);
  if (geo) {
    patches.push({
      name: "geo", value: geo,
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED,
      /**
       * ⚠️ NARROWED TO NOTHING, for the same reason the offer's edge is. `geo` invalidates
       * `structure`, and the structure being written in this very batch was built FOR
       * this geo — flagging it would mark the freshest value in the document stale.
       */
      invalidates: [],
    });
  }

  const res = await persistStrategyFields({
    supabase, userId, conversationId, conversation, productId, patches,
  }).catch(() => ({ persisted: false }));
  if (res.persisted) wrote.push(...patches.map((p) => p.name));

  // The reasoning, lifted from what the strategist already wrote. Document-level, so it
  // rides alongside the fields rather than pretending to be one of them.
  const narrative = narrativeFromPlan(planData);
  if (narrative.bet || narrative.restraints.length) {
    const narrRes = await persistStrategyNarrative({
      supabase, userId, conversationId, conversation, productId, ...narrative,
    }).catch(() => ({ persisted: false }));
    if (narrRes.persisted) wrote.push("reasoning");
  }

  /**
   * ## ⚠️ RETURNED, NOT JUST STORED — WHICH WAS THE WHOLE POINT AND WAS MISSING
   *
   * Recording the bet fixed half the problem. The owner's words were "all this
   * information that blot is thinking behind the scenes is necessary to surface to the
   * user", and a row in a jsonb column surfaces nothing. `restraint_reasons` already
   * reaches the plan brief; `bet` reached nothing anybody could read.
   *
   * ⚠️ HANDED TO THE TOOL RESULT RATHER THAN A NEW PROMPT BLOCK. A block would be a
   * second voice beside renderDiagnosisStateBlock, and two blocks stating one fact is
   * how one of them starts getting obeyed instead of the other. The build is a tool Blot
   * always calls and always reads, so its result is where this belongs.
   */
  return { recorded: wrote.length > 0, wrote, narrative };
}
