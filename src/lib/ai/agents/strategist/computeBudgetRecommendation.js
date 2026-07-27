/**
 * Deterministic budget recommendation engine — runs every gather turn so
 * Blot has a math-driven recommendation regardless of how the budget was
 * stated (intake card, chat extraction, or not yet at all).
 *
 * NOW ASYNC: invokes AI Call A (relevanceMatcher) and AI Call B
 * (funnelEstimator) when needed. Both are cached by hashed key so most turns
 * hit cache (<10ms) instead of incurring the AI round-trip. Math itself
 * stays deterministic — AI provides sourced inputs, code runs the formulas.
 *
 * Verdict cases:
 *   1. "missing"        — projection ok, user hasn't stated yet
 *   2. "no_projection"  — no calibrated, no relevance match, no AI estimate,
 *                          no playbook fallback. Strategist asks user.
 *   3. "too_low"        — stated < 70% of recommended
 *   4. "right"          — stated 70-150% of recommended
 *   5. "too_high"       — stated > 150% of recommended
 *
 * Projection cascade (ad-set level only — campaign rollup deprecated):
 *   0. Per-product Blot history (product_learnings) — pure aggregator over
 *      prior Blot-run campaigns ON THIS EXACT PRODUCT. Highest-fidelity prior;
 *      short-circuits the rest of the cascade when ≥1 complete campaign exists
 *      for the chosen product. No AI call, instant.
 *   1. AI Call A (relevanceMatcher) at ad-set granularity. Two paths inside:
 *      a) Clean-segment fast-path: when ≥5 past ad sets share product +
 *         audience role + optimization event, deterministic spend-weighted
 *         CPA rollup. No AI call, instant. Replaces the old Layer 1
 *         calibrated-past-campaigns layer with same-or-better signal
 *         because it matches segment instead of averaging everything.
 *      b) AI per-ad-set matching when the clean segment doesn't trigger.
 *         AI tags each past ad set's role (cpm_ctr_cvr / partial / exclude).
 *         Stat-power gate: ≥50 qualifying events from cpm_ctr_cvr matches.
 *   2. Blot platform_benchmarks — strict per-segment median CPA when ≥10
 *      cross-customer Blot campaigns exist. Pure synchronous read; no AI call.
 *      Auto-no-ops when the segment doesn't yet have enough campaigns.
 *   3. AI Call B pure recall (funnelEstimator) — fast, training-data ranges
 *   4. AI Call B grounded (funnelEstimatorGrounded) — Tavily web fetch +
 *      AI synthesis. Slower (~5-15s) but every range traces to a real URL.
 *   5. null → verdict "no_projection" (Blot asks user what to test with)
 *
 * Why no campaign-level rollup layer anymore: real DTC users almost never
 * have homogeneous campaign history (they're testing multiple products /
 * audiences / objectives). Averaging across mixed campaigns produces
 * meaningless rollups. The ad set IS the strategic unit on Meta — that's
 * where targeting, optimization, and budget live. Relevance matching at
 * that level surfaces the right past efforts; the clean-segment fast-path
 * preserves the statistical-confidence case when it genuinely applies.
 *
 * Static playbook code (resolveBenchmarks.js, /playbooks/industryBenchmarks.js,
 * /playbooks/industryObjectiveBenchmarks.js, /playbooks/benchmarks.js) is
 * deprecated and no longer in this cascade. The get_industry_benchmarks tool
 * still wraps it for ad-hoc LLM lookup, but the budget recommendation never
 * routes through fabricated benchmark layers anymore.
 *
 * Each step's output preserves a `projected_source` label so the system
 * prompt and UI can articulate where the number came from honestly.
 *
 * The midpoint-sizing principle: every projection resolves to a {low, mid,
 * high} range, and `projected_cpa_cents` / `recommended_daily_cents` size on
 * the MIDPOINT — the expected cost per sale, not the worst-case auction. This
 * is the single number every surface reads (chat budget advice AND the
 * committed plan), so they can never hand out two different "cost per sale".
 * The high end stays in `projected_cpa_range_cents` so Blot still surfaces the
 * expensive-auction case honestly ("could run as high as $X"); it just no
 * longer silently inflates the recommended budget. Historically the range
 * layers (relevance / funnel estimator) anchored on the HIGH end while the
 * point layers (product history / network / user-stated) reported their
 * central estimate — same engine, two conventions — which is what let the
 * budget drift between the chat number and the plan number.
 *
 * Force-use override (user opt-in): when `working_draft.user_inputs.budget_intent.force_use_past_data
 * === true`, relevanceMatcher's pre-call learning-phase filter is skipped
 * AND the projected range high-end is widened to the worst-performing
 * matched ad set's CPA. Honors uncertainty without hiding it.
 *
 * Returns null when AOV or margin aren't yet known (the profit anchor is
 * meaningless without economics).
 */

import { effectiveAov, effectiveMargin, effectiveBudget, forceUsePastData, chosenProduct } from "./resolvers";
import { applyOfferToEconomics } from "@/lib/ads/business/applyOfferEconomics";
import { aggregateProductLearnings } from "./loaders/productLearningsLoader";
import { readPlatformBenchmarkProjection } from "./loaders/platformBenchmarksLoader";
import { computeBiasMultiplier, widenHighEndByMultiplier } from "./projectionCalibration";
import { projectCpaFromFunnel, projectCpaRangeFromFunnel, calculateBreakEvenCPA, recommendedLearningDailyCents } from "@/lib/ads/business/mathHelpers";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { deriveProductType } from "@/lib/ads/business/resolveBenchmarks";
import { deriveBrandRecognition } from "@/lib/ads/business/deriveBrandRecognition";
import { relevanceMatcher } from "./relevanceMatcher";
import { funnelEstimator } from "./funnelEstimator";
import { funnelEstimatorGrounded } from "./funnelEstimatorGrounded";
import { canUseRetention } from "@/lib/audiences/state";

const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;
const PROFIT_BUFFER_PCT = 0.30;     // target_cpa = break_even × (1 - buffer)
const TOO_LOW_THRESHOLD = 0.7;      // stated < 70% of recommended
const TOO_HIGH_THRESHOLD = 1.5;     // stated > 150% of recommended

// Conservative CPM spread when published benchmarks lack p25/p75 percentiles
// (L5 industry_objective and similar). Empirically CPMs for the same industry
// vary ~±40% between cheap and expensive auctions; this is the floor multiplier
// for the high-CPM end so the funnel projection stays honest.
const CPM_HIGH_FALLBACK_MULT = 1.4;
const CPM_LOW_FALLBACK_MULT = 0.7;

/**
 * Project CPA from benchmark funnel mechanics, picking the conservative
 * (high-CPM) end. Returns null when funnel pieces are insufficient.
 *
 * This is the honest projection — same auction mechanics Meta runs, just
 * sized for the expensive-auction case so the recommended budget survives
 * landing on the wrong side of CPM variance.
 */
function projectFromBenchmarksConservative(benchmarks) {
  if (!benchmarks) return null;
  if (!benchmarks.cpmCents || benchmarks.cpmCents <= 0) return null;
  if (!benchmarks.ctrPct || benchmarks.ctrPct <= 0) return null;
  if (!benchmarks.cvrPct || benchmarks.cvrPct <= 0) return null;

  // Prefer p75 from real percentile data (L3/L4 platform layer); fall back
  // to a multiplier on median CPM when p75 is absent (L5/L6/L7 published).
  const cpmHigh = benchmarks.perMetric?.cpm_cents?.p75
    ?? Math.round(benchmarks.cpmCents * CPM_HIGH_FALLBACK_MULT);

  return projectCpaFromFunnel({
    cpmCents: cpmHigh,
    ctrPct: benchmarks.ctrPct,
    cvrPct: benchmarks.cvrPct,
  });
}

/**
 * Project from AI Call A's matched ad sets. Uses ad sets where AI tagged the
 * role as `cpm_ctr_cvr` only — those are the matches with full funnel
 * portability. Other roles (cpm_only, cpm_ctr_only) supply partial signal
 * but we don't try to mix them with industry CVR in v0; if no full-funnel
 * matches exist, caller falls through to Call B.
 *
 * Weighted by AI's `weight` field × spend (recent-and-large dominates).
 *
 * Returns null when no qualifying matches.
 *
 * @param {Object} relevanceOutput - from relevanceMatcher
 * @param {Array} pastAdSets - the input pool (we look up performance fields)
 * @param {boolean} forceUse - widen range high to worst-performing match
 */
/**
 * Tier-driven high-end widening. Strong-tier matches use observed range as-is
 * (statistically powerful enough that p25/p75 already honors variance).
 * Moderate-tier matches widen the high end +25% to honor lower stat power.
 * Force-use is treated as moderate by definition (user opted past the gate).
 */
const TIER_HIGH_WIDENING = {
  strong: 1.0,
  moderate: 1.25,
};

function projectFromRelevanceMatches(relevanceOutput, pastAdSets, forceUse = false, tier = "moderate") {
  if (!relevanceOutput?.matched_ad_sets?.length) return null;
  const adsetsById = new Map(pastAdSets.map((a) => [a.ad_set_id, a]));

  const fullMatches = relevanceOutput.matched_ad_sets
    .filter((m) => m.role === "cpm_ctr_cvr" && m.weight > 0)
    .map((m) => ({ match: m, adset: adsetsById.get(m.ad_set_id) }))
    .filter(({ adset }) => adset
      && adset.performance?.cpm_cents != null
      && adset.performance?.ctr_pct != null
      && adset.performance?.cvr_pct != null
      // Gate on event_type matching purchase. cpm_ctr_cvr is supposed to mean
      // "full funnel portable" — that's only true when the past ad set's
      // measured event matches the projection's target event. A
      // LEAD_GENERATION ad set's CVR is conversion-to-lead, not conversion-
      // to-purchase, so it can't anchor a SALES projection's CVR.
      && (adset.performance?.event_type == null  // legacy data without event_type — trust AI tagging
          || adset.performance?.event_type === "purchase"));

  if (fullMatches.length === 0) return null;

  // Weighted averages: AI weight × spend (recent-large dominates).
  let weightSum = 0;
  let cpmAcc = 0, ctrAcc = 0, cvrAcc = 0;
  for (const { match, adset } of fullMatches) {
    const w = match.weight * (adset.performance.spend_cents || 1);
    weightSum += w;
    cpmAcc += adset.performance.cpm_cents * w;
    ctrAcc += adset.performance.ctr_pct * w;
    cvrAcc += adset.performance.cvr_pct * w;
  }
  if (weightSum <= 0) return null;

  const cpmCents = Math.round(cpmAcc / weightSum);
  const ctrPct = ctrAcc / weightSum;
  const cvrPct = cvrAcc / weightSum;

  // Mid projection from weighted means.
  const midCpa = projectCpaFromFunnel({ cpmCents, ctrPct, cvrPct });
  if (midCpa == null) return null;

  // Low/high range from observed cost-per-event across matched ad sets.
  // Safe to use directly here because fullMatches was already gated to
  // event_type === "purchase" (or legacy null) above — these costs are
  // honest CPAs.
  const cpas = fullMatches
    .map(({ adset }) => adset.performance.cost_per_event_cents)
    .filter((c) => c != null && c > 0);
  let low = midCpa, high = midCpa;
  if (cpas.length > 0) {
    low = Math.min(...cpas);
    high = Math.max(...cpas);
  }

  // Tier-driven high-end widening. Force-use degrades to moderate widening
  // because the user explicitly opted past the stat-power gate — projection
  // should honor that lower confidence with a wider band.
  const effectiveTier = forceUse ? "moderate" : tier;
  const wideningFactor = TIER_HIGH_WIDENING[effectiveTier] ?? TIER_HIGH_WIDENING.moderate;
  const widenedHigh = Math.round(high * wideningFactor);
  const projectedCpa = Math.max(widenedHigh, midCpa);

  // Confidence cascades from tier: strong → high (capped at AI's match_quality);
  // moderate → moderate (cap).
  const confidence = effectiveTier === "strong"
    ? (relevanceOutput.match_quality === "strong" ? "high" : "moderate")
    : "moderate";

  return {
    projected_cpa_cents: projectedCpa,
    range: { low, mid: midCpa, high: widenedHigh },
    confidence,
    tier: effectiveTier,
    contributing_ad_set_ids: fullMatches.map(({ match }) => match.ad_set_id),
  };
}

/**
 * Partial projection — used when AI Call A returned `cpm_ctr_only` matches
 * (cross-product OR same-product-still-in-learning) but no full-funnel
 * matches. Blends user's actual CPM + CTR with industry CVR via a cvr-only
 * funnelEstimator call.
 *
 * Strictly better than industry-only estimate when applicable: real auction
 * price + real creative response from the user's own data, only the
 * product-specific CVR comes from industry sources.
 *
 * Confidence is always capped at "moderate" — even if both inputs are great,
 * the BLEND introduces uncertainty (we're combining two probability
 * distributions). Strategist surfaces this honestly.
 *
 * Returns null when:
 *   - No cpm_ctr_only matches with weight ≥ 0.3
 *   - User CPM/CTR values missing on matches
 *   - funnelEstimator declined / returned no CVR
 *   - tier is "excluded" and forceUse is false
 */
async function projectFromPartialMatches(
  relevanceOutput,
  pastAdSets,
  forceUse,
  tier,
  { product, intent, brand, customer, pixel, cache, cacheUpdates }
) {
  if (!relevanceOutput?.matched_ad_sets?.length) return null;
  if (tier === "excluded" && !forceUse) return null;

  const adsetsById = new Map(pastAdSets.map((a) => [a.ad_set_id, a]));
  const partialMatches = relevanceOutput.matched_ad_sets
    .filter((m) => m.role === "cpm_ctr_only" && m.weight >= 0.3)
    .map((m) => ({ match: m, adset: adsetsById.get(m.ad_set_id) }))
    .filter(({ adset }) => adset
      && adset.performance?.cpm_cents != null
      && adset.performance?.ctr_pct != null);

  if (partialMatches.length === 0) return null;

  // Weighted CPM + CTR from user's actual data. Same weighting as full
  // projection (AI weight × spend) so recent-large dominates.
  let weightSum = 0, cpmAcc = 0, ctrAcc = 0;
  for (const { match, adset } of partialMatches) {
    const w = match.weight * (adset.performance.spend_cents || 1);
    weightSum += w;
    cpmAcc += adset.performance.cpm_cents * w;
    ctrAcc += adset.performance.ctr_pct * w;
  }
  if (weightSum <= 0) return null;
  const userCpm = Math.round(cpmAcc / weightSum);
  const userCtr = ctrAcc / weightSum;

  // Industry CVR via partial-mode funnelEstimator. Cache key isolates this
  // single-metric request from the full-triple cache.
  const cvrEstimate = await funnelEstimator({
    product, intent, brand, customer, pixel, cache, cacheUpdates,
    metrics: ["cvr"],
  });
  if (cvrEstimate.declined || !cvrEstimate.cvr_pct) return null;

  // Project: low industry CVR → high CPA (conservative for sizing).
  const high = projectCpaFromFunnel({ cpmCents: userCpm, ctrPct: userCtr, cvrPct: cvrEstimate.cvr_pct.low });
  const mid = projectCpaFromFunnel({ cpmCents: userCpm, ctrPct: userCtr, cvrPct: cvrEstimate.cvr_pct.mid });
  const low = projectCpaFromFunnel({ cpmCents: userCpm, ctrPct: userCtr, cvrPct: cvrEstimate.cvr_pct.high });
  if (high == null || mid == null || low == null) return null;

  // Apply tier widening on high end. Strong-tier partial matches are still
  // partial — moderate confidence cap applies regardless.
  const wideningFactor = TIER_HIGH_WIDENING[tier] ?? TIER_HIGH_WIDENING.moderate;
  const widenedHigh = Math.round(high * wideningFactor);

  return {
    projected_cpa_cents: Math.max(widenedHigh, mid),
    range: { low, mid, high: widenedHigh },
    // Always moderate — blending user data + industry data introduces
    // uncertainty even when both inputs are individually high-confidence.
    confidence: "moderate",
    tier,
    contributing_ad_set_ids: partialMatches.map(({ match }) => match.ad_set_id),
    user_cpm_cents: userCpm,
    user_ctr_pct: userCtr,
    industry_cvr: cvrEstimate.cvr_pct,
  };
}

/**
 * Project from AI Call B (funnelEstimator) output. Uses the high end of CPM
 * range × industry CTR × CVR (mid points). Returns null when Call B declined
 * or any required range is missing.
 */
function projectFromFunnelEstimate(estimate) {
  if (!estimate || estimate.declined) return null;
  if (!estimate.cpm_cents || !estimate.ctr_pct || !estimate.cvr_pct) return null;

  const cpmHigh = estimate.cpm_cents.high;
  const cpmMid = estimate.cpm_cents.mid;
  const cpmLow = estimate.cpm_cents.low;
  const ctrPct = estimate.ctr_pct.mid;
  const cvrPct = estimate.cvr_pct.mid;

  const high = projectCpaFromFunnel({ cpmCents: cpmHigh, ctrPct, cvrPct });
  const mid = projectCpaFromFunnel({ cpmCents: cpmMid, ctrPct, cvrPct });
  const low = projectCpaFromFunnel({ cpmCents: cpmLow, ctrPct, cvrPct });
  if (high == null || mid == null || low == null) return null;

  // Confidence resolves to the LOWEST per-metric confidence — the chain is
  // only as strong as its weakest link.
  const confLevels = [estimate.cpm_cents.confidence, estimate.ctr_pct.confidence, estimate.cvr_pct.confidence];
  const order = { high: 3, moderate: 2, low: 1 };
  const minConf = confLevels.reduce((acc, c) => (order[c] || 0) < (order[acc] || 0) ? c : acc, "high");

  return {
    projected_cpa_cents: high,    // size against conservative high
    range: { low, mid, high },
    confidence: minConf,
    sources: {
      cpm: estimate.cpm_cents.sources,
      ctr: estimate.ctr_pct.sources,
      cvr: estimate.cvr_pct.sources,
    },
    reasoning: estimate.reasoning,
  };
}

/**
 * Compute the {low, mid, high} CPA band so the strategist can surface the
 * spread to the user instead of pretending a point estimate is precise.
 * Returns null when funnel pieces are insufficient.
 */
function projectRangeFromBenchmarks(benchmarks) {
  if (!benchmarks) return null;
  if (!benchmarks.cpmCents || benchmarks.cpmCents <= 0) return null;
  if (!benchmarks.ctrPct || benchmarks.ctrPct <= 0) return null;
  if (!benchmarks.cvrPct || benchmarks.cvrPct <= 0) return null;

  const cpmLow = benchmarks.perMetric?.cpm_cents?.p25
    ?? Math.round(benchmarks.cpmCents * CPM_LOW_FALLBACK_MULT);
  const cpmHigh = benchmarks.perMetric?.cpm_cents?.p75
    ?? Math.round(benchmarks.cpmCents * CPM_HIGH_FALLBACK_MULT);

  return projectCpaRangeFromFunnel({
    cpmLowCents: cpmLow,
    cpmHighCents: cpmHigh,
    ctrPct: benchmarks.ctrPct,
    cvrPct: benchmarks.cvrPct,
  });
}

/**
 * @typedef {"missing"|"no_projection"|"too_low"|"right"|"too_high"} BudgetVerdict
 *
 * @typedef {Object} CpaRange
 * @property {number} low      — cheapest plausible delivery (CPM_low end)
 * @property {number} mid      — median CPM funnel projection
 * @property {number} high     — expensive delivery (CPM_high end), used as
 *                                the projected_cpa anchor for budget sizing
 *
 * @typedef {Object} BudgetRecommendation
 * @property {number} break_even_cpa_cents
 * @property {number} target_cpa_cents
 * @property {number|null} projected_cpa_cents — null when no source resolves
 * @property {"user_stated"|"layer_0_product_learnings"|"calibrated_past_campaigns"|"relevance_matched_funnel"|"relevance_matched_partial"|"layer_2_blot_network"|"funnel_estimator_sourced"|"funnel_estimator_grounded"|"benchmarks_funnel"|"benchmarks_published_cpa"|null} projected_source
 * @property {string|null} projected_confidence — "high"|"moderate"|"low"|null
 * @property {number|null} projected_layer — benchmarks layer (L1..L7) when source is static benchmarks
 * @property {CpaRange|null} projected_cpa_range_cents
 * @property {Object|null} relevance_match — full relevanceMatcher output when source is relevance_matched_funnel; null otherwise. Surfaced by UI to render "Why this number" + "Use my past data anyway" affordance.
 * @property {Object|null} funnel_estimate — full funnelEstimator output when source is funnel_estimator_sourced; null otherwise. Surfaced by UI to render sources + reasoning.
 * @property {number|null} recommended_daily_cents — null when no projection
 * @property {number|null} stated_daily_cents — null when user hasn't stated yet
 * @property {number|null} variance_ratio — stated / recommended; null when missing
 * @property {BudgetVerdict} verdict
 * @property {boolean|null} profitable — projected_cpa ≤ break_even_cpa; null
 *                                        when projection unavailable
 * @property {number} aov_cents
 * @property {number} margin_pct
 */

/**
 * Build the new-campaign intent payload AI Call A and Call B both consume.
 * Centralizes the shape so changes to "what AI sees" happen in one place.
 *
 * NOTE: this is read-only — it doesn't mutate working_draft. AI calls receive
 * a slim copy with just the dimensions that matter for projection.
 */
function buildCampaignIntent({ workingDraft, contextSnapshot, aov, margin }) {
  const product = chosenProduct(workingDraft, contextSnapshot);
  const business = contextSnapshot?.business || null;
  const geo = workingDraft?.user_inputs?.geo_intent || null;
  const customerListChoice = workingDraft?.user_inputs?.customer_list_choice;
  // Audience role drives projection: retention audiences have different
  // CPM/CTR/CVR shape than cold prospecting. Only flip to retention when the
  // chosen list ACTUALLY qualifies (Meta-deliverable AND >= 1,000 matched).
  // Just having a list selected isn't enough — most plans use a small list
  // for EXCLUSION on a cold-prospecting campaign, which is still a cold
  // audience role for projection purposes. Mis-classifying a 100-row
  // exclusion list as "retention" anchored the CPM 10-20% high and shifted
  // CVR ceiling, producing a budget recommendation that didn't match the
  // plan the recommendation engine actually built downstream.
  let plannedAudienceRole = "cold";
  if (customerListChoice && customerListChoice !== "cold_prospecting") {
    const audienceRow = (contextSnapshot?.meta?.audiences || []).find((a) => a.id === customerListChoice);
    const audienceShape = audienceRow
      ? {
          status: "uploaded",
          meta_match_count: audienceRow.meta_match_count,
          meta_delivery_status: audienceRow.meta_delivery_status,
          meta_operation_status: audienceRow.meta_operation_status,
          meta_match_count_is_floor: !!audienceRow.is_approximate,
        }
      : null;
    if (canUseRetention(audienceShape)) {
      plannedAudienceRole = "retention";
    }
  }
  // Optimization event for SALES is PURCHASE in v5.
  const plannedOptEvent = "PURCHASE";
  // Stated daily cents (for context, not a projection input).
  const budgetIntent = workingDraft?.user_inputs?.budget_intent;
  const plannedDailyCents = budgetIntent?.period === "daily" && Number.isFinite(budgetIntent?.amount_cents)
    ? budgetIntent.amount_cents
    : null;

  return {
    product: {
      id: product?.id || null,
      name: product?.name || product?.title || null,
      // product_type is derivable from the business's industry (physical_product
      // for ecommerce) — it doesn't change the plan structure, benchmarks already
      // default it, and it's a minor funnel-CVR input. So we never block on it or
      // ask the user; default it here so the funnel always has a stable value.
      type: product?.product_type || deriveProductType(business?.industry),
      price_cents: product?.price_cents ?? null,
      // ACQUISITION side keys on the ADVERTISED PRICE, not AOV. The customer
      // evaluates the price they see in the ad ($34.95 pad), and that price
      // drives click-through + conversion rate — so the funnel estimator (CPM ×
      // CTR × CVR → projected CPA → learning floor) must bracket on price. Using
      // AOV here mis-classified a $35 product with a $105 basket as a premium
      // $105 product, lowered the CVR estimate, and inflated the floor. AOV is
      // the VALUE side (break-even / headroom, line ~533) — kept on aov.value.
      aov_cents: product?.price_cents ?? aov.value,
      margin_pct: margin.value,
      landing_url: product?.landing_page_url || product?.product_url || null,
      industry: business?.industry || null,
    },
    planned_audience_role: plannedAudienceRole,
    planned_geo: {
      countries: Array.isArray(geo?.countries) ? geo.countries : ["US"],
      regions: Array.isArray(geo?.regions) ? geo.regions : [],
      radius_miles: geo?.radius_miles ?? null,
    },
    planned_optimization_event: plannedOptEvent,
    planned_daily_budget_cents: plannedDailyCents,
    current_iso_date: new Date().toISOString().slice(0, 10),
  };
}

/**
 * Build inputs for funnelEstimator. Pulls brand recognition + customer LTV
 * + pixel maturity from context_snapshot.
 *
 * Stub-field semantics: `domain_age_days` and `has_social_presence` have no
 * real derivation pipeline today (no DB column, no scrape pass). We pass the
 * literal string "unknown" downstream so the LLM treats them as "not
 * researched yet" — distinct from a verified "no" / "0" which would unfairly
 * suppress CVR estimates. The funnel cache also buckets "unknown" separately,
 * so once the derivation pipeline lands, cache entries diverge correctly
 * without a schema bump. See TODO in funnelEstimateCache.js header for the
 * planned derivations.
 *
 * `recognition_signal` is also a known-bad signal today (just an
 * onboarding-completion proxy via has_brand_kit) — flagged for a separate
 * session to compute from domain age + social + brand kit + follower count.
 */
function buildFunnelEstimatorContext({ contextSnapshot }) {
  const business = contextSnapshot?.business || null;
  const economics = business?.economics || null;
  const meta = contextSnapshot?.meta || null;
  return {
    brand: {
      // Derived from real Shopify traction (monthly orders/revenue + repeat
      // rate) — a brand with buyers converts better, so it shouldn't be scored
      // at the most conservative "unknown" bucket. Returns "unknown" when there's
      // no traction data, preserving prior behavior. The has_brand_kit proxy
      // (deleted) was unreliable — a brand kit doesn't mean the brand is known.
      recognition_signal: deriveBrandRecognition({
        monthlyRevenueCents: economics?.monthly_revenue_cents ?? null,
        monthlyOrderCount: economics?.monthly_order_count ?? null,
        repeatRatePct: economics?.repeat_rate_pct ?? null,
      }),
      // Stub — no derivation pipeline today. Pass literal "unknown" so
      // downstream prompt + cache treat as not-researched, not "0 days".
      domain_age_days: "unknown",
      // Stub — `business.social_links` is not a real column. Pass literal
      // "unknown" rather than collapsing missing data to false.
      has_social_presence: "unknown",
    },
    customer: {
      ltv_cents: economics?.ltv_cents ?? null,
      repeat_rate: economics?.repeat_purchase_rate_pct ?? null,
      monthly_revenue_cents: economics?.monthly_revenue_cents ?? null,
    },
    pixel: {
      // Real data when Meta is connected; null when not — bucket function
      // maps null → "unknown" (distinct from verified-cold pixel).
      event_count_lifetime: meta?.pixel_event_volumes_28d?.Purchase ?? null,
      days_since_last_event: null, // not currently tracked; future enhancement
    },
  };
}

/**
 * @param {{ workingDraft: Object, contextSnapshot: Object, cache?: Object, cacheUpdates?: Object }} args
 * @returns {Promise<BudgetRecommendation | null>}
 */
export async function computeBudgetRecommendation({ workingDraft, contextSnapshot, cache, cacheUpdates, supabase = null, userId = null, pinnedProjection = null }) {
  const aov = effectiveAov(workingDraft, contextSnapshot);
  const margin = effectiveMargin(workingDraft, contextSnapshot);
  if (aov.value == null || margin.value == null) {
    return null;
  }

  // OFFER economics guardrail — fold a confirmed offer's margin/AOV hit into the
  // numbers the break-even math runs on. A 20%-off promo drops real contribution,
  // so the break-even CPA the campaign can afford drops with it. Applied here AND
  // in composePrefilled (same helper, same user_inputs.offer) so the budget card
  // and the plan brief never disagree. No offer → passthrough (applied=false).
  const offerEcon = applyOfferToEconomics({
    aovCents: aov.value,
    marginPct: margin.value,
    offer: workingDraft?.user_inputs?.offer || null,
  });
  const econAovCents = offerEcon.aov_cents;
  const econMarginPct = offerEcon.margin_pct;

  // Single source of truth for the CPA anchors — the SAME primitives the plan
  // itself uses (buildSalesPlan / buildHypothesis), so the budget the user is
  // recommended and the plan that gets built share one formula. Previously this
  // reimplemented them inline (round-of-round), which drifted ~1¢ from the
  // plan's computeTargetCpa (single floor). See BLOT-PIPELINE-UNIFICATION.
  // Break-even runs on the POST-OFFER economics so the deal shows up as a lower
  // affordable CPA (and a weaker profitability verdict when it goes underwater).
  const breakEvenCpaCents = calculateBreakEvenCPA(econAovCents, econMarginPct);
  const targetCpaCents = computeTargetCpa(econAovCents, econMarginPct, PROFIT_BUFFER_PCT);

  // Projected CPA cascade — best signal first. The point of "best" here is
  // accuracy, not optimism: we'd rather report null than fabricate a number.
  let projectedCpaCents = null;
  let projectedRange = null;
  let projectedSource = null;
  let projectedConfidence = null;
  let projectedLayer = null;
  let relevanceMatch = null;
  let funnelEstimate = null;

  const calibrated = contextSnapshot?.meta?.calibrated_metrics;
  const benchmarks = contextSnapshot?.benchmarks;
  const pastAdSets = contextSnapshot?.meta?.past_ad_sets || [];
  const newCampaignIntent = buildCampaignIntent({ workingDraft, contextSnapshot, aov, margin });
  const forceUse = forceUsePastData(workingDraft);

  // Live cache view — overlays cacheUpdates (this turn's writes) onto the
  // DB-persisted cache (read at request time). Without this, when
  // runStrategist calls computeBudgetRecommendation twice in one turn (once
  // pre-tool, once post-tool re-pass), the second call doesn't see the
  // first call's cache writes and re-fires the AI calls with the same
  // inputs but slightly different stochastic outputs. That's a real cost
  // bug AND a UX bug (user sees different numbers across the same turn).
  const liveCache = { ...(cache || {}) };
  if (cacheUpdates) {
    for (const [k, v] of Object.entries(cacheUpdates)) {
      if (v !== undefined) liveCache[k] = v;
    }
  }

  // ── AI-call gate: skip Call A + Call B until product economics are
  // user-confirmed. The real cache-key risk the gate exists to avoid is
  // `product_type=null` — that flips the funnel-estimator cache key on the
  // very next turn (when the pricing card fills it in) and forces a re-run.
  // AOV is NOT load-bearing for the projection: AI Call B uses AOV only as
  // context for CVR reasoning and as a cache-bucket bracket, and the daily-
  // budget formula (projected_cpa × 50 ÷ 7) doesn't touch AOV at all.
  //
  // The product_pricing card lets users skip the AOV field by design (many
  // early users genuinely don't know their basket AOV). Requiring raw
  // `product.aov_cents` here would silently kill the projection for every
  // such user — and `effectiveAov` already falls back to `product.price_cents`
  // for the break-even math. Mirror that contract here: accept aov_cents OR
  // price_cents > 0 as "AOV available enough to run the cascade."
  //
  // Still gated on: a chosen product, a margin, and (aov OR price). product_type
  // is NO LONGER a gate — it's derived from the business's industry in
  // buildCampaignIntent (stable default = physical_product), so it never blocks
  // the projection and the cache key stays stable without forcing the user to
  // set it. Break-even + target_cpa are always computed regardless.
  const product = chosenProduct(workingDraft, contextSnapshot);
  const hasAovOrPriceFallback = (product?.aov_cents != null && product.aov_cents > 0)
    || (product?.price_cents != null && product.price_cents > 0);
  const productEconomicsComplete = product
    && hasAovOrPriceFallback
    && product.margin_pct != null && product.margin_pct > 0;

  // Projection readiness = product economics ONLY. Audience role + geo are
  // NON-BLOCKING in the conversational flow: buildCampaignIntent already
  // defaults them (audience=cold, geo=US) so Blot can always offer a budget
  // recommendation without first marching the user through geo/audience cards.
  // If the user later sets a real audience/geo (via a soft nudge), the rec
  // recomputes next turn — the cache keeps the re-fire cheap, and a deliberate
  // parameter change making the number move is expected, not a surprise jump.
  // audienceConfirmed / geoConfirmed are retained for the debug log only.
  const audienceConfirmed = workingDraft?.user_inputs?.customer_list_choice != null;
  const geoConfirmed = workingDraft?.user_inputs?.geo_intent != null;
  const intentDimensionsComplete = productEconomicsComplete;

  console.log("\n[cpa-debug:computeBudgetRecommendation] CASCADE START");
  console.dir({
    aov_cents: aov.value, aov_source: aov.source,
    margin_pct: margin.value, margin_source: margin.source,
    break_even_cpa_cents: breakEvenCpaCents,
    target_cpa_cents: targetCpaCents,
    product_economics_complete: productEconomicsComplete,
    audience_confirmed: audienceConfirmed,
    geo_confirmed: geoConfirmed,
    intent_dimensions_complete: intentDimensionsComplete,
    available_inputs: {
      calibrated_present: !!calibrated?.cpa_blended_cents,
      calibrated_confidence: calibrated?.confidence || null,
      past_ad_sets_count: pastAdSets.length,
      benchmarks_present: !!benchmarks?.cpmCents,
      benchmark_layer: benchmarks?.layer || null,
      force_use_past_data: forceUse,
    },
  }, { depth: null, colors: true });

  if (!intentDimensionsComplete) {
    console.log(`[cpa-debug:cascade] AI CALLS GATED — product economics incomplete (margin + (aov_cents OR price_cents)). No projection until confirmed.`);
  }

  // ── Layer U: user-stated performance (highest priority) ──
  // The user reported a real cost-per-sale from their OWN campaigns (passed via
  // propose_plan_document's stated_cpa_cents). Their measured number beats every
  // model we have, so it short-circuits the whole cascade. We still gate on
  // product economics being complete (need AOV + margin for the profitability
  // read) and band it ±20% to reflect that it's a single self-reported figure,
  // not a verified distribution — confidence stays "moderate", and
  // buildDecisionNotes surfaces a "connect your campaign to verify" note off
  // this source. If they later connect Meta, Layer 0/1 real data supersedes it.
  const statedCpaCents = workingDraft?.user_inputs?.stated_performance?.cpa_cents;
  if (projectedCpaCents == null && intentDimensionsComplete && statedCpaCents > 0) {
    projectedCpaCents = statedCpaCents;
    projectedRange = {
      low: Math.round(statedCpaCents * 0.8),
      high: Math.round(statedCpaCents * 1.2),
    };
    projectedSource = "user_stated";
    projectedConfidence = "moderate";
    projectedLayer = -1;
    console.log(`[cpa-debug:cascade] LAYER U FIRED — user_stated ($${(projectedCpaCents / 100).toFixed(2)} CPA reported by user, range $${(projectedRange.low / 100).toFixed(2)}-$${(projectedRange.high / 100).toFixed(2)})`);
  }

  // ── Layer P: pinned projection (the conversation's committed CPA) ──
  // When an earlier surface (the chat budget advisor, or a prior plan build)
  // already committed a projected CPA for this product this conversation, we
  // adopt it verbatim instead of re-running the cascade. This is what makes
  // the plan echo the exact "cost per sale" the user was already shown — the
  // fix for the $150-vs-$208 divergence. A fresh user-stated CPA (Layer U,
  // above) still wins, because a number the user just reported beats a pin.
  // The pin's mid is already the midpoint estimate, so normalization is a
  // no-op on it.
  if (projectedCpaCents == null && intentDimensionsComplete && pinnedProjection?.projected_cpa_range_cents?.mid > 0) {
    const r = pinnedProjection.projected_cpa_range_cents;
    projectedCpaCents = r.mid;
    projectedRange = { low: r.low, mid: r.mid, high: r.high };
    projectedSource = pinnedProjection.projected_source || "pinned";
    projectedConfidence = pinnedProjection.projected_confidence || "moderate";
    console.log(`[cpa-debug:cascade] LAYER P FIRED — pinned projection ($${(projectedCpaCents/100).toFixed(2)} CPA, range $${(r.low/100).toFixed(2)}-$${(r.high/100).toFixed(2)}, source=${projectedSource})`);
  }

  // ── Layer 0: per-product Blot history (product_learnings) ──
  // Highest-fidelity prior: Blot has previously run campaigns ON THIS EXACT
  // PRODUCT and the actual_metrics came back. Short-circuits the rest of the
  // cascade only when ≥2 complete campaigns exist — a SINGLE campaign's mean is
  // too noisy to fully replace credible benchmarks, so n=1 falls through to the
  // finer-grained ad-set relevance matcher (Layer 1), which reads that same
  // campaign's ad sets with proper ranges instead of a blunt campaign-mean override.
  // Pure synchronous aggregator over already-loaded contextSnapshot.
  if (projectedCpaCents == null && intentDimensionsComplete && product?.id) {
    const learnings = aggregateProductLearnings({
      contextSnapshot,
      productId: product.id,
      objective: workingDraft?.user_inputs?.objective_choice || null,
    });
    if (learnings && learnings.campaign_count >= 2) {
      projectedCpaCents = learnings.weighted_avg_cpa_cents;
      projectedRange = { low: learnings.p25_cpa_cents, high: learnings.p75_cpa_cents };
      projectedSource = "layer_0_product_learnings";
      // Cross-objective priors (a Leads CPA borrowed for a Sales plan) are weak —
      // never "high" no matter the count. Same-objective: 3+ campaigns is a solid
      // base (high), exactly 2 is still thin (moderate).
      projectedConfidence = !learnings.objective_matched
        ? "low"
        : learnings.campaign_count >= 3 ? "high" : "moderate";
      projectedLayer = 0;
      console.log(`[cpa-debug:cascade] LAYER 0 FIRED — product_learnings (${learnings.campaign_count} prior campaign${learnings.campaign_count === 1 ? "" : "s"}, objective_matched=${learnings.objective_matched}, $${(projectedCpaCents/100).toFixed(2)} CPA, range $${(projectedRange.low/100).toFixed(2)}-$${(projectedRange.high/100).toFixed(2)}, last run ${learnings.last_run_date || "n/a"})`);
    }
  }

  // ── Layer 1: AI Call A — relevance matcher on past ad sets ──
  // Includes the clean-segment fast-path internally (≥5 past ad sets sharing
  // product + audience role + opt event → deterministic rollup, no AI call).
  // Skip when there are no past ad sets to match against, OR when product
  // economics aren't user-confirmed yet (saves tokens — see gate at top).
  //
  // Campaign-level calibrated rollup (formerly Layer 1) is no longer in the
  // cascade — real DTC users have mixed campaign history, so the rollup
  // averaged irrelevant data. The ad-set-level clean-segment fast-path
  // preserves the high-volume same-segment case when it genuinely applies.
  if (projectedCpaCents == null && pastAdSets.length > 0 && intentDimensionsComplete) {
    try {
      relevanceMatch = await relevanceMatcher({
        pastAdSets,
        newCampaignIntent,
        cache: liveCache,
        cacheUpdates,
        forceUsePastData: forceUse,
      });
      // Clean-segment fast-path returned a deterministic rollup — use directly.
      if (relevanceMatch.source_detail === "clean_segment_rollup" && relevanceMatch.rollup_cpa_cents) {
        projectedCpaCents = relevanceMatch.rollup_cpa_cents;
        projectedRange = relevanceMatch.rollup_range_cents;
        projectedSource = "relevance_matched_funnel";
        projectedConfidence = "high"; // homogeneous segment + statistical rollup
        console.log(`[cpa-debug:cascade] LAYER 1 FIRED (CLEAN-SEGMENT FAST-PATH) — ${relevanceMatch.matched_ad_sets.length} ad sets, $${(projectedCpaCents/100).toFixed(2)} CPA, range $${(projectedRange.low/100).toFixed(2)}-$${(projectedRange.high/100).toFixed(2)}`);
      } else {
        // AI relevance match — use matches when tier qualifies OR force-use is on.
        const shouldUseMatches = relevanceMatch.tier !== "excluded" || forceUse;
        if (shouldUseMatches) {
          const projectionTier = relevanceMatch.tier === "excluded" ? "moderate" : relevanceMatch.tier;
          const projection = projectFromRelevanceMatches(relevanceMatch, pastAdSets, forceUse, projectionTier);
          if (projection) {
            projectedCpaCents = projection.projected_cpa_cents;
            projectedRange = projection.range;
            projectedSource = "relevance_matched_funnel";
            projectedConfidence = projection.confidence;
            console.log(`[cpa-debug:cascade] LAYER 1 FIRED (AI MATCH, tier=${projection.tier}) — relevance_matched_funnel ($${(projectedCpaCents/100).toFixed(2)} CPA from ${projection.contributing_ad_set_ids?.length || 0} matched ad sets, range $${(projection.range.low/100).toFixed(2)}-$${(projection.range.high/100).toFixed(2)})`);
          } else {
            // No full-funnel matches — try Partial path (cpm_ctr_only matches).
            // Uses user's actual CPM + CTR with industry CVR. Strictly better
            // than industry-only when partial matches exist.
            const estimatorContext = buildFunnelEstimatorContext({ contextSnapshot });
            const partial = await projectFromPartialMatches(
              relevanceMatch, pastAdSets, forceUse, projectionTier,
              {
                product: newCampaignIntent.product,
                intent: newCampaignIntent,
                brand: estimatorContext.brand,
                customer: estimatorContext.customer,
                pixel: estimatorContext.pixel,
                cache: liveCache,
                cacheUpdates,
              },
            );
            if (partial) {
              projectedCpaCents = partial.projected_cpa_cents;
              projectedRange = partial.range;
              projectedSource = "relevance_matched_partial";
              projectedConfidence = partial.confidence;
              console.log(`[cpa-debug:cascade] LAYER 1 FIRED (PARTIAL) — relevance_matched_partial ($${(projectedCpaCents/100).toFixed(2)} CPA from user CPM=${partial.user_cpm_cents}¢ × user CTR=${partial.user_ctr_pct.toFixed(2)}% × industry CVR, range $${(partial.range.low/100).toFixed(2)}-$${(partial.range.high/100).toFixed(2)})`);
            } else {
              console.log("[cpa-debug:cascade] Layer 1 AI match skipped — no full-funnel OR partial matches usable; falling through to Call B");
            }
          }
        } else {
          console.log(`[cpa-debug:cascade] Layer 1 AI match skipped — tier=excluded (${relevanceMatch.qualifying_events} events, freshest ${relevanceMatch.freshest_recency_days}d) and force_use_past_data=false; falling through to Call B`);
        }
      }
    } catch (err) {
      console.warn("[cpa-debug:cascade] relevanceMatcher threw, falling through to Call B:", err.message);
    }
  } else if (projectedCpaCents == null && pastAdSets.length === 0) {
    console.log("[cpa-debug:cascade] Layer 2 skipped — no past_ad_sets in context (clean slate or no Meta connection)");
  }

  // ── Layer 2: Blot platform_benchmarks (real cross-customer signal) ──
  // Triggers when the resolved benchmarks slot has a strict per-segment
  // platform_benchmarks hit with ≥10 campaigns. Pure synchronous read off
  // contextSnapshot.benchmarks (loaders already ran the resolver). Auto-no-ops
  // when Blot's table doesn't yet have enough campaigns for this segment —
  // cascade falls through to Layer 3 unchanged.
  if (projectedCpaCents == null && intentDimensionsComplete) {
    const network = readPlatformBenchmarkProjection({ contextSnapshot });
    if (network) {
      projectedCpaCents = network.median_cpa_cents;
      projectedRange = { low: network.p25_cpa_cents, high: network.p75_cpa_cents };
      projectedSource = "layer_2_blot_network";
      projectedConfidence = "high";
      projectedLayer = 2;
      console.log(`[cpa-debug:cascade] LAYER 2 FIRED — blot_network ($${(projectedCpaCents/100).toFixed(2)} CPA from ${network.campaign_count} matched Blot campaigns, range $${(projectedRange.low/100).toFixed(2)}-$${(projectedRange.high/100).toFixed(2)})`);
    }
  }

  // ── Layer 3: AI Call B — funnel estimator (sourced ranges) ──
  // Same gate as Layer 2 — skip until all intent dimensions are user-confirmed.
  if (projectedCpaCents == null && intentDimensionsComplete) {
    try {
      const estimatorContext = buildFunnelEstimatorContext({ contextSnapshot });
      funnelEstimate = await funnelEstimator({
        product: newCampaignIntent.product,
        intent: newCampaignIntent,
        brand: estimatorContext.brand,
        customer: estimatorContext.customer,
        pixel: estimatorContext.pixel,
        cache: liveCache,
        cacheUpdates,
      });
      const projection = projectFromFunnelEstimate(funnelEstimate);
      if (projection) {
        projectedCpaCents = projection.projected_cpa_cents;
        projectedRange = projection.range;
        projectedSource = "funnel_estimator_sourced";
        projectedConfidence = projection.confidence;
        console.log(`[cpa-debug:cascade] LAYER 3 FIRED — funnel_estimator_sourced (raw high $${(projectedCpaCents/100).toFixed(2)}, range $${(projection.range.low/100).toFixed(2)}-$${(projection.range.high/100).toFixed(2)}, midpoint-normalized below, ${projection.confidence} confidence)`);
      } else {
        console.log(`[cpa-debug:cascade] Layer 3 skipped — funnelEstimator returned no usable projection (declined: ${funnelEstimate.declined}, reason: ${funnelEstimate.decline_reason || "n/a"}); falling through to playbook fallback`);
      }
    } catch (err) {
      console.warn("[cpa-debug:cascade] funnelEstimator threw, falling through to playbook:", err.message);
    }
  }

  // ── Layer 4: AI Call B grounded (Tavily web search + AI synthesis) ──
  // Last fallback before no_projection. Fires only when Call B pure-recall
  // declined / failed. Adds ~5-15s latency for the Tavily fetch + synthesis,
  // but produces verifiable URL-cited ranges. Cached 7d so repeat hits are
  // instant.
  //
  // This REPLACES the static playbook fallback layer. Playbook code remains
  // in /playbooks/* and resolveBenchmarks.js for the get_industry_benchmarks
  // tool (which the LLM can still call as ad-hoc context), but the cascade
  // no longer routes through fabricated benchmark layers — every projection
  // now traces to real data (calibrated history / past ad sets / web sources).
  if (projectedCpaCents == null && intentDimensionsComplete) {
    try {
      const estimatorContext = buildFunnelEstimatorContext({ contextSnapshot });
      const grounded = await funnelEstimatorGrounded({
        product: newCampaignIntent.product,
        intent: newCampaignIntent,
        brand: estimatorContext.brand,
        customer: estimatorContext.customer,
        pixel: estimatorContext.pixel,
        cache: liveCache,
        cacheUpdates,
      });
      const projection = projectFromFunnelEstimate(grounded);
      if (projection) {
        projectedCpaCents = projection.projected_cpa_cents;
        projectedRange = projection.range;
        projectedSource = "funnel_estimator_grounded";
        projectedConfidence = projection.confidence;
        funnelEstimate = grounded; // overwrite — same shape, downstream consumers don't differentiate
        console.log(`[cpa-debug:cascade] LAYER 4 FIRED — funnel_estimator_grounded (Tavily + AI, raw high $${(projectedCpaCents/100).toFixed(2)}, range $${(projection.range.low/100).toFixed(2)}-$${(projection.range.high/100).toFixed(2)}, midpoint-normalized below, ${grounded.fetched_url_count || 0} fetched URLs)`);
      } else {
        console.log(`[cpa-debug:cascade] Layer 4 skipped — grounded estimator declined (${grounded.decline_reason}); falling through to no_projection`);
      }
    } catch (err) {
      console.warn("[cpa-debug:cascade] funnelEstimatorGrounded threw, falling through to no_projection:", err.message);
    }
    if (projectedCpaCents == null) {
      console.log("[cpa-debug:cascade] ALL LAYERS FAILED — verdict will be no_projection (Blot will ask user)");
    }
  } else if (projectedCpaCents == null && !intentDimensionsComplete) {
    console.log("[cpa-debug:cascade] verdict no_projection — intent dimensions incomplete, no fallback (we don't fabricate before user provides inputs)");
  }

  // ── Self-calibration overlay ──────────────────────────────────────────
  // Widen the projection range's high end when this user's prior campaigns
  // for this layer source ran HIGHER CPA than the layer projected. Dormant
  // until ≥10 closed checkpoints exist for the source — until then,
  // multiplier=1.0 and the projection passes through unchanged.
  let calibrationApplied = null;
  if (projectedCpaCents != null && projectedSource && supabase && userId) {
    const calibration = await computeBiasMultiplier({
      supabase, userId, layerSource: projectedSource,
    });
    if (calibration.multiplier > 1.0) {
      const widened = widenHighEndByMultiplier(projectedRange, calibration.multiplier);
      if (widened !== projectedRange) {
        console.log(`[strategist:calibration] applied multiplier ${calibration.multiplier.toFixed(2)} to ${projectedSource} high end (sample_size=${calibration.sample_size}, confidence=${calibration.confidence})`);
        projectedRange = widened;
        calibrationApplied = calibration;
      }
    }
  }

  // ── Midpoint normalization (single source of truth) ──────────────────
  // Collapse the two per-layer conventions into one: projected_cpa_cents is
  // ALWAYS the range midpoint (the expected cost per sale). Range layers
  // (relevance / funnel estimator) set projectedCpaCents to their HIGH end
  // above; point layers (product history / network / user-stated) set it to
  // their central estimate but left projectedRange without a `mid`. Here we
  // reconcile: take the range's mid when present, else the central point
  // estimate, and rebuild a complete {low, mid, high} range around it. Every
  // downstream surface reads projected_cpa_cents (= mid), so the chat budget
  // advice and the committed plan can no longer diverge (the $150-vs-$208 bug).
  if (projectedCpaCents != null) {
    const rawRange = projectedRange || {};
    const midCents = Number.isFinite(rawRange.mid) ? rawRange.mid : projectedCpaCents;
    const lowCents = Number.isFinite(rawRange.low) ? rawRange.low : Math.round(midCents * 0.8);
    const highCents = Number.isFinite(rawRange.high) ? rawRange.high : Math.round(midCents * 1.2);
    projectedRange = { low: lowCents, mid: midCents, high: highCents };
    projectedCpaCents = midCents;
  }

  // Round the recommendation UP to a clean $5 increment so the number we hand
  // the user is a real dollar amount, not a $1818.22 fractional cents value
  // they can't reasonably type back. Rounding UP (not nearest) is deliberate:
  // rounding DOWN could tell the user a budget that doesn't clear Meta's
  // learning-phase floor. Downstream feasibility's sustainable_ad_set_counts
  // uses Math.floor(stated / minDaily) — without this rounding, $1818.22 floor
  // + $1818.00 stated = count 0, and the plan silently degrades from PURCHASE
  // to a softer optimization event even though the user accepted the very
  // budget we recommended. Sizes on the MIDPOINT CPA (see normalization above).
  const recommendedDailyCents = projectedCpaCents != null
    ? recommendedLearningDailyCents(projectedCpaCents, LEARNING_EVENTS)
    : null;
  // Profitability verdict on the midpoint (expected) CPA — the operating
  // estimate. The range high stays available for an honest "even in the
  // expensive-auction case" caveat.
  const profitable = projectedCpaCents != null
    ? projectedCpaCents <= breakEvenCpaCents
    : null;

  // Stated → daily-equivalent normalization. Lifetime / weekly / monthly are
  // converted so the variance comparison is apples-to-apples.
  const budget = effectiveBudget(workingDraft);
  const stated = budget.value;
  let statedDailyCents = null;
  if (stated && stated.amount_cents > 0) {
    if (stated.period === "daily") {
      statedDailyCents = stated.amount_cents;
    } else if (stated.period === "weekly") {
      statedDailyCents = Math.round(stated.amount_cents / 7);
    } else if (stated.period === "monthly") {
      statedDailyCents = Math.round(stated.amount_cents / 30);
    } else if (stated.period === "lifetime") {
      // Lifetime needs duration; pull from schedule_intent or legacy
      // budget_intent.duration_days. If duration unknown, can't normalize —
      // leave statedDailyCents null so verdict stays "missing" until schedule
      // step fills.
      const dur = workingDraft?.user_inputs?.schedule_intent?.duration_days
        ?? workingDraft?.user_inputs?.budget_intent?.duration_days
        ?? null;
      if (dur && dur > 0) statedDailyCents = Math.round(stated.amount_cents / dur);
    }
  }

  // Verdict precedence:
  //   1. no_projection  — projection unavailable; nothing to compare against
  //   2. missing        — projection ok but user hasn't stated a budget
  //   3. too_low/right/too_high — both numbers exist; ratio drives verdict
  let verdict;
  let varianceRatio = null;
  if (recommendedDailyCents == null) {
    verdict = "no_projection";
  } else if (statedDailyCents == null) {
    verdict = "missing";
  } else {
    varianceRatio = statedDailyCents / recommendedDailyCents;
    if (varianceRatio < TOO_LOW_THRESHOLD) verdict = "too_low";
    else if (varianceRatio > TOO_HIGH_THRESHOLD) verdict = "too_high";
    else verdict = "right";
  }

  console.log("[cpa-debug:computeBudgetRecommendation] CASCADE END — final");
  console.dir({
    projected_source: projectedSource,
    projected_cpa: projectedCpaCents != null ? `$${(projectedCpaCents/100).toFixed(2)}` : null,
    projected_range: projectedRange ? `$${(projectedRange.low/100).toFixed(2)}-$${(projectedRange.high/100).toFixed(2)}` : null,
    confidence: projectedConfidence,
    profitable,
    recommended_daily: recommendedDailyCents != null ? `$${(recommendedDailyCents/100).toFixed(2)}/day` : null,
    stated_daily: statedDailyCents != null ? `$${(statedDailyCents/100).toFixed(2)}/day` : null,
    verdict,
  }, { depth: null, colors: true });

  return {
    break_even_cpa_cents: breakEvenCpaCents,
    target_cpa_cents: targetCpaCents,
    projected_cpa_cents: projectedCpaCents,
    projected_source: projectedSource,
    projected_confidence: projectedConfidence,
    projected_layer: projectedLayer,
    projected_cpa_range_cents: projectedRange,
    calibration_applied: calibrationApplied, // null when no widening fired
    relevance_match: relevanceMatch,    // null unless Call A ran
    funnel_estimate: funnelEstimate,    // null unless Call B ran
    recommended_daily_cents: recommendedDailyCents,
    stated_daily_cents: statedDailyCents,
    variance_ratio: varianceRatio,
    verdict,
    profitable,
    aov_cents: aov.value,
    aov_source: aov.source,        // "user_override" | "product_aov" | "product_price"
    margin_pct: margin.value,
    margin_source: margin.source,
    // Post-offer economics when a confirmed offer moved the numbers — carries
    // base_vs_effective AOV/margin so the brief can show "40% → 32% after the
    // deal". null when no offer or no economic impact. break_even/target above
    // already reflect these.
    offer_economics: offerEcon.applied ? offerEcon : null,
  };
}
