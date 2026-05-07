import { toMetaObjective } from "./objectiveMapping";

/**
 * Bayesian past-vs-industry blending — half-point at 50 events.
 *
 * pastWeight = totalEvents / (totalEvents + 50)
 *
 * - 0 events:    0% past, 100% industry
 * - 5 events:    9% past, 91% industry  (small pull from your data)
 * - 25 events:   33% past, 67% industry
 * - 50 events:   50% past, 50% industry (equal weight — Meta's learning phase number)
 * - 100 events:  67% past, 33% industry
 * - 200 events:  80% past, 20% industry
 * - 1000 events: 95% past, 5% industry  (industry as a sanity anchor)
 *
 * 50 is the half-point because it matches Meta's documented learning phase exit
 * threshold: the same number of events at which Meta considers the algorithm to
 * have enough data to optimize. Same statistical logic applies to deriving
 * stable rates from past data.
 */
const BAYESIAN_HALF_POINT_EVENTS = 50;

/**
 * Per-metric portability factors for past-data blending.
 *
 * CPM is mostly auction-driven (audience demand, geo, placement, account
 * quality score) but ~30-40% of CPM variance is driven by ad relevance
 * scoring — i.e., creative quality. Since the next campaign's creative is
 * unknown at intake time, we discount past CPM slightly. 0.8 reflects that
 * CPM is mostly portable but not fully.
 *
 * CTR is much more creative-dependent. Same account, same audience, but
 * different hook/copy/imagery can swing CTR 3-5×. There's an account-level
 * operator-skill component (some advertisers consistently write better hooks)
 * so we don't drop CTR blending entirely — but we treat it as half as
 * portable as CPM. 0.5 reflects that.
 *
 * CVR isn't blended at all (always industry) — see resolveCalibratedMetrics.
 *
 * Applied as multipliers on the Bayesian past-weight: a user with 100 events
 * and ~67% raw past weight blends to 67%×0.8=53% past for CPM and
 * 67%×0.5=33% past for CTR.
 */
const CPM_PAST_WEIGHT_FACTOR = 0.8;
const CTR_PAST_WEIGHT_FACTOR = 0.5;

export function bayesianPastWeight(totalEvents) {
  if (!totalEvents || totalEvents <= 0) return 0;
  return totalEvents / (totalEvents + BAYESIAN_HALF_POINT_EVENTS);
}

/**
 * Directional dampening — reduces past weight when a past metric deviates from
 * industry in EITHER direction. Catches outliers, broken targeting, tracking
 * anomalies, and small-sample noise that the half-point mechanism alone misses.
 *
 * Symmetric (deviation in either direction is suspicious) because for the new
 * metrics (CPM/CTR/CVR), both extremes are anomalous:
 *   - High CTR: bots, click-bait, click-optimization cherry-picking
 *   - High CVR: small-sample artifact, tracking double-fires
 *   - Low/high CPM: niche audience or broken targeting
 *
 * Applied per-metric so a campaign with honest CPM/CTR but an anomalous CVR
 * keeps weight on the honest metrics and anchors the suspect one to industry.
 */
export function deviationRatio(pastValue, industryValue) {
  if (!industryValue || industryValue <= 0) return 1.0;
  if (!pastValue || pastValue <= 0) return 1.0;
  return Math.max(pastValue / industryValue, industryValue / pastValue);
}

/**
 * Raw dampening curve — symmetric, sample-size-blind. The exported
 * dampeningFactor wraps this with sample-size scaling and (optional)
 * asymmetric conservative-direction softening.
 */
function rawDampening(deviation) {
  if (deviation <= 1.5) return 1.0;     // within 50%: trust fully
  if (deviation <= 2.5) return 0.8;     // 1.5-2.5x: mild haircut
  if (deviation <= 4) return 0.5;       // 2.5-4x: half trust
  return 0.25;                           // > 4x: extreme — almost certainly anomalous
}

/**
 * Scales how aggressively rawDampening should reduce past-data trust, based
 * on how much data the user actually has. Returns a value in [0, 1] that
 * gets multiplied against `(1 - rawDampening)` — high values mean dampening
 * applies fully (small samples), low values mean dampening barely applies
 * (large samples).
 *
 * Why: a 5× CPM deviation from a 20-impression sample is almost certainly
 * noise. A 5× CPM deviation from 50,000 impressions is your actual auction
 * reality — pulling toward industry would be overcorrecting.
 *
 * Default sample-size proxy: impressions for CPM/CTR (rate metrics). CVR
 * isn't blended so this isn't called for it.
 */
function sampleSizeDampenScale(sampleSize) {
  if (sampleSize == null) return 1.0;
  if (sampleSize <= 50) return 1.0;       // full dampening — small sample
  if (sampleSize <= 200) return 0.6;      // partial — moderate confidence
  if (sampleSize <= 1000) return 0.3;     // minimal — well-measured
  return 0.1;                              // nearly off — high-confidence sample
}

/**
 * Apply dampening to past-data trust. Sample-size aware: large-sample
 * deviations preserve more past weight. Optionally asymmetric: when the
 * deviation is in the conservative direction for the budget recommendation
 * (e.g., past CPM > industry CPM = more expensive auction), the dampening
 * is softened halfway toward 1.0 — we trust real account-level cost
 * signals more than industry medians.
 *
 * @param {number} deviation - From deviationRatio (≥ 1.0)
 * @param {Object} [options]
 * @param {number} [options.sampleSize] - Volume metric (impressions for rate
 *   metrics). Without it, falls back to old sample-size-blind behavior.
 * @param {boolean} [options.isConservativeDirection] - True when past data
 *   deviates in the direction that would yield a larger budget recommendation
 *   (under-budgeting is the worse failure mode).
 */
export function dampeningFactor(deviation, options = {}) {
  const { sampleSize = null, isConservativeDirection = false } = options;
  let raw = rawDampening(deviation);

  // Asymmetric softening: deviation in the "more conservative budget" direction
  // is a real account signal, not an anomaly. Pull halfway toward 1.0.
  if (isConservativeDirection) {
    raw = raw + (1 - raw) * 0.5;
  }

  // Sample-size scaling: scale the haircut by how confident we are in the
  // measurement. effectiveDampening = 1 - (1 - raw) × scale.
  const scale = sampleSizeDampenScale(sampleSize);
  return 1 - (1 - raw) * scale;
}

/**
 * Bayesian blend of one metric: past × weight + industry × (1 - weight),
 * where weight is the basePastWeight reduced by directional dampening.
 *
 * Returns the blended value AND the effective past weight (for UI transparency).
 * If past is null, returns industry. If industry is null, returns past.
 * If both are null, returns null.
 */
/**
 * @param {Object} args
 * @param {number} args.pastValue
 * @param {number} args.industryValue
 * @param {number} args.basePastWeight - Bayesian weight from event count
 * @param {number} [args.sampleSize] - Impression count for rate-metric
 *   confidence. Drives sample-size-aware dampening.
 * @param {"past_higher"|"past_lower"|null} [args.conservativeDirection] -
 *   Which direction of deviation is the conservative one for the budget
 *   recommendation. CPM uses "past_higher" (more expensive = bigger
 *   budget = safer). CTR uses "past_lower". CVR isn't blended.
 */
export function blendMetric({
  pastValue,
  industryValue,
  basePastWeight,
  sampleSize = null,
  conservativeDirection = null,
}) {
  if (pastValue == null && industryValue == null) {
    return { value: null, effectivePastWeight: 0 };
  }
  if (pastValue == null) {
    return { value: industryValue, effectivePastWeight: 0 };
  }
  if (industryValue == null) {
    return { value: pastValue, effectivePastWeight: 1 };
  }
  const dev = deviationRatio(pastValue, industryValue);
  const isConservativeDirection =
    (conservativeDirection === "past_higher" && pastValue > industryValue) ||
    (conservativeDirection === "past_lower" && pastValue < industryValue);
  const dampening = dampeningFactor(dev, { sampleSize, isConservativeDirection });
  const effectiveWeight = basePastWeight * dampening;
  const blended = pastValue * effectiveWeight + industryValue * (1 - effectiveWeight);
  return { value: blended, effectivePastWeight: effectiveWeight };
}

/**
 * Resolve CPM/CTR/CVR via Bayesian blending of past calibration with industry.
 * Single source of truth — used by prefillPlanFields and proposePlanDocument.
 *
 * Upper-funnel-only blending: CPM and CTR are calibrated from past account
 * history (matched-objective primary, cross-objective fallback with 0.7×
 * dampen on CTR). CVR is NEVER blended from past Meta campaigns because
 * it's product- and landing-page-specific — past account CVR is a misleading
 * signal for a new product. CVR always returns industry. Future work: pull
 * CVR from Shopify (store-wide conversion rate) when connected.
 *
 * @param {Object} args
 * @param {Object|null} args.planCalibrated - Per-plan calibrated metrics payload
 * @param {Object|null} args.industryMetrics - Already-extracted { cpmCents, ctrPct, cvrPct }
 * @param {string} args.currentObjective - Meta objective key for the new campaign
 * @returns {{ cpmCents, ctrPct, cvrPct, source, pastWeight }}
 */
export function resolveCalibratedMetrics({ planCalibrated, industryMetrics, currentObjective }) {
  const industry = industryMetrics || { cpmCents: null, ctrPct: null, cvrPct: null };
  const objectiveMatches = planCalibrated?.objective && currentObjective
    && toMetaObjective(planCalibrated.objective) === toMetaObjective(currentObjective);

  const hasMatchedPast = planCalibrated && objectiveMatches && (
    planCalibrated.meta_cpm_cents != null ||
    planCalibrated.meta_ctr_pct != null ||
    planCalibrated.meta_cvr_pct != null
  );

  // Cross-objective upper-funnel pool (CPM + CTR only). Populated by the
  // rollup function from ALL past campaigns regardless of objective. Used
  // when no matching-objective past data exists so we still get value from
  // the user's history instead of falling all the way back to industry.
  const crossObj = planCalibrated?.cross_objective || null;
  const hasCrossObjUpperFunnel = !!(crossObj && (crossObj.cpm_cents != null || crossObj.ctr_pct != null));

  // Past-only path (no industry to blend against — rare). CVR is never
  // sourced from past Meta campaigns: it's product- and landing-page-specific
  // and not a reliable account-wide signal. Stays at industry (null here
  // because we hit this branch only when industry CVR is missing).
  if (hasMatchedPast && industry.cpmCents == null) {
    return {
      cpmCents: planCalibrated.meta_cpm_cents,
      ctrPct: planCalibrated.meta_ctr_pct,
      cvrPct: industry.cvrPct,
      source: "past_campaigns",
      pastWeight: 1.0,
      cpmPastWeight: 1.0,
      ctrPastWeight: 1.0,
    };
  }

  // No matching-objective past data — try cross-objective upper funnel before
  // falling all the way back to industry. CVR / costPerResult stay industry
  // because lower-funnel rates aren't portable across objectives.
  if (!hasMatchedPast) {
    if (hasCrossObjUpperFunnel && industry.cpmCents != null) {
      const upperEvents = crossObj.total_events || 0;
      const upperImpressions = crossObj.total_impressions || 0;
      const upperLinkClicks = crossObj.total_link_clicks || 0;
      // For cross-objective fallback, use impressions for past-data confidence —
      // the user has no matched-objective conversions but their account has
      // measured CPM/CTR via the impression volume of other-objective campaigns.
      // bayesianPastWeight on events would be near-zero (no conversions), but
      // we DO have rate-metric confidence from impression volume.
      //
      // Conversion: impressions / 200 ≈ "events-equivalent" for the Bayesian
      // half-point. 10,000 impressions → 50 effective events → 0.5 weight,
      // matching the half-trust point design of bayesianPastWeight. CPM/CTR
      // standard error tightens around 5-10k impressions for typical rates,
      // which is roughly where 50 conversions land in confidence terms.
      const upperWeight = bayesianPastWeight(Math.max(upperEvents, Math.round(upperImpressions / 200)));
      const cpm = blendMetric({
        pastValue: crossObj.cpm_cents,
        industryValue: industry.cpmCents,
        // CPM is mostly auction-driven but ~30% creative-coupled — discount
        // past slightly. See CPM_PAST_WEIGHT_FACTOR docstring.
        basePastWeight: upperWeight * CPM_PAST_WEIGHT_FACTOR,
        sampleSize: upperImpressions,
        conservativeDirection: "past_higher",
      });
      const ctr = blendMetric({
        pastValue: crossObj.ctr_pct,
        industryValue: industry.ctrPct,
        // CTR is creative-dependent — past account CTR carries half the
        // signal of past CPM. See CTR_PAST_WEIGHT_FACTOR docstring.
        basePastWeight: upperWeight * CTR_PAST_WEIGHT_FACTOR,
        sampleSize: upperLinkClicks,
        conservativeDirection: "past_lower",
      });
      const maxUpperWeight = Math.max(cpm.effectivePastWeight, ctr.effectivePastWeight);
      let source;
      if (maxUpperWeight >= 0.7) source = "past_campaigns_upper_funnel";
      else if (maxUpperWeight >= 0.1) source = "blend_upper_funnel";
      else source = "industry_benchmark";
      return {
        cpmCents: cpm.value != null ? Math.round(cpm.value) : null,
        ctrPct: ctr.value != null ? Math.round(ctr.value * 100) / 100 : null,
        cvrPct: industry.cvrPct,  // strict-match metric — fall back to industry
        source,
        pastWeight: Math.round(maxUpperWeight * 100) / 100,
        cpmPastWeight: Math.round(cpm.effectivePastWeight * 100) / 100,
        ctrPastWeight: Math.round(ctr.effectivePastWeight * 100) / 100,
      };
    }
    if (industry.cpmCents != null) {
      return { ...industry, source: "industry_benchmark", pastWeight: 0, cpmPastWeight: 0, ctrPastWeight: 0 };
    }
    return { cpmCents: null, ctrPct: null, cvrPct: null, source: "none", pastWeight: 0, cpmPastWeight: 0, ctrPastWeight: 0 };
  }

  // Bayesian blend path — matching objective. Upper funnel (CPM, CTR) gets
  // calibrated from matched past data. CVR is NEVER blended from past Meta
  // campaigns: it's product- and landing-page-specific, not an account-wide
  // signal. Always uses industry CVR.
  const totalEvents = planCalibrated.total_events || 0;
  const totalImpressions = planCalibrated.total_impressions || 0;
  const totalLinkClicks = planCalibrated.total_link_clicks || 0;
  const basePastWeight = bayesianPastWeight(totalEvents);

  const cpm = blendMetric({
    pastValue: planCalibrated.meta_cpm_cents,
    industryValue: industry.cpmCents,
    // CPM is mostly portable but ~30% creative-coupled — see docstring.
    basePastWeight: basePastWeight * CPM_PAST_WEIGHT_FACTOR,
    sampleSize: totalImpressions,
    conservativeDirection: "past_higher",
  });
  const ctr = blendMetric({
    pastValue: planCalibrated.meta_ctr_pct,
    industryValue: industry.ctrPct,
    // CTR carries half the cross-campaign signal of CPM (creative-driven).
    basePastWeight: basePastWeight * CTR_PAST_WEIGHT_FACTOR,
    sampleSize: totalLinkClicks,
    conservativeDirection: "past_lower",
  });

  const maxEffectiveWeight = Math.max(
    cpm.effectivePastWeight, ctr.effectivePastWeight
  );
  let source;
  if (maxEffectiveWeight >= 0.7) source = "past_campaigns";
  else if (maxEffectiveWeight >= 0.1) source = "blend";
  else source = "industry_benchmark";

  return {
    cpmCents: cpm.value != null ? Math.round(cpm.value) : null,
    ctrPct: ctr.value != null ? Math.round(ctr.value * 100) / 100 : null,
    cvrPct: industry.cvrPct,
    source,
    pastWeight: Math.round(maxEffectiveWeight * 100) / 100,
    cpmPastWeight: Math.round(cpm.effectivePastWeight * 100) / 100,
    ctrPastWeight: Math.round(ctr.effectivePastWeight * 100) / 100,
  };
}

/**
 * Build the calibrated_metrics payload shape consumed by prefillPlanFields and
 * proposePlanDocument. Pure shape conversion from the rollup result.
 *
 * Returns null if there's no usable signal — caller falls back to industry.
 *
 * @param {RollupResult & { objective: string|null }} rollup
 * @param {string} [source]
 * @returns {Object|null}
 */
export function buildCalibratedMetricsPayload(rollup, source = "past_campaigns") {
  if (!rollup) return null;
  // Allow payload generation even with zero matched campaigns when the user
  // has cross-objective upper-funnel signal — CPM/CTR can still be calibrated
  // from non-matching past campaigns. resolveCalibratedMetrics decides how
  // to apply it (upper funnel only; CVR + costPerResult stay industry).
  const hasMatchedSignal =
    rollup.matchedObjectiveCount > 0 &&
    (rollup.blendedCpmCents != null || rollup.blendedCtrPct != null || rollup.blendedCvrPct != null);
  const hasCrossObjSignal = rollup.crossObjective &&
    (rollup.crossObjective.cpmCents != null || rollup.crossObjective.ctrPct != null);
  if (!hasMatchedSignal && !hasCrossObjSignal) return null;

  return {
    meta_cpm_cents: rollup.blendedCpmCents,
    meta_ctr_pct: rollup.blendedCtrPct,
    meta_cvr_pct: rollup.blendedCvrPct,
    objective: rollup.objective,
    campaign_count: rollup.matchedObjectiveCount,
    // total_events drives the Bayesian half-point. Sum of primary events
    // (purchases / leads / clicks / etc.) across matching campaigns only.
    total_events: rollup.totalMatchedEvents,
    // total_impressions / total_link_clicks drive sample-size-aware
    // deviation dampening for rate metrics. Large impression/click samples
    // mean the past CPM/CTR is well-measured even when conversions are
    // sparse — the dampener should soften when these are large.
    total_impressions: rollup.totalMatchedImpressions ?? 0,
    total_link_clicks: rollup.totalMatchedLinkClicks ?? 0,
    total_spend_cents: rollup.perCampaign
      .filter((c) => c.matchesObjective)
      .reduce((sum, c) => sum + c.spendCents, 0),
    // Cross-objective upper-funnel pool — used when no matching-objective
    // past data exists, so users with mixed history still benefit from
    // their CPM/CTR signal instead of falling back to industry medians.
    cross_objective: rollup.crossObjective ? {
      cpm_cents: rollup.crossObjective.cpmCents,
      ctr_pct: rollup.crossObjective.ctrPct,
      // Raw aggregates — display these in "Your past" column. The corrected
      // cpm_cents / ctr_pct above are what the blender consumes downstream.
      cpm_cents_raw: rollup.crossObjective.cpmCentsRaw ?? null,
      ctr_pct_raw: rollup.crossObjective.ctrPctRaw ?? null,
      ctr_dampened: !!rollup.crossObjective.ctrDampened,
      cpm_corrected: !!rollup.crossObjective.cpmCorrected,
      total_events: rollup.crossObjective.totalEvents,
      total_impressions: rollup.crossObjective.totalImpressions ?? 0,
      total_link_clicks: rollup.crossObjective.totalLinkClicks ?? 0,
      contributing_campaigns: rollup.crossObjective.contributingCampaigns,
    } : null,
    source,
  };
}

/**
 * Cost-per-result label for a Meta objective. CPA is purchase-specific;
 * other objectives use different cost-per-X labels because the "result" they
 * optimize for is a different event entirely.
 */
const COST_LABEL_BY_OBJECTIVE = {
  OUTCOME_SALES: "CPA",
  OUTCOME_LEADS: "CPL",
  OUTCOME_TRAFFIC: "CPC",
  OUTCOME_AWARENESS: "CPM",
  OUTCOME_ENGAGEMENT: "CPE",
  OUTCOME_APP_PROMOTION: "CPI",
};

export function costLabelForObjective(metaObjective) {
  return COST_LABEL_BY_OBJECTIVE[metaObjective] || "Cost/result";
}

/**
 * rollupMetricsFromCampaigns — blend past Meta campaign performance into a single
 * set of "calibrated metrics" that personalize Blot's projections.
 *
 * Inputs: an array of full campaign objects (the same shape returned by
 *   /api/ads/meta/campaigns), and the current campaign's Meta objective.
 *
 * Output: weighted-average upper-funnel CPM + CTR (CVR is NOT blended —
 *   see below), plus a per-campaign breakdown for UI display and a range
 *   of CPA values across selections.
 *
 * UPPER-FUNNEL ONLY (CPM, CTR):
 *   CPM and CTR are calibrated from past Meta campaigns whose objective
 *   matches the current campaign's. They're partially portable across
 *   objectives (audience + creative driven), so a cross-objective pool also
 *   contributes when matched data is thin (CTR gets a 0.7× dampen).
 *
 * CVR IS NEVER BLENDED FROM PAST META CAMPAIGNS:
 *   Past account CVR is product- and landing-page-specific. A CVR from one
 *   product's campaigns does not predict another product's CVR even on the
 *   same account. CVR is always sourced from industry benchmarks at
 *   resolveCalibratedMetrics. blendedCvrPct is left at null in this
 *   payload to preserve shape for callers that still read it.
 *
 * Weighting logic (within the matched subset):
 *   weight_i = recency_decay(daysAgo_i) × spend_i
 *   normalized: w_i = weight_i / Σ weights
 *   blended_metric = Σ (w_i × metric_i)
 *
 *   Recent + high-spend campaigns dominate. Old + low-spend campaigns barely
 *   move the needle.
 */

/**
 * @typedef {Object} CampaignBreakdown
 * @property {string} id
 * @property {string} name
 * @property {string} objective - Display label (e.g. "Conversions")
 * @property {string} objectiveRaw - Meta key (e.g. "OUTCOME_SALES")
 * @property {string} updatedTime - ISO timestamp
 * @property {number} ageDays
 * @property {number} spendCents
 * @property {number} impressions
 * @property {number} clicks
 * @property {number} conversions
 * @property {number|null} cpaCents
 * @property {number|null} cpmCents
 * @property {number|null} ctrPct
 * @property {number|null} cvrPct
 * @property {number} weight - Normalized weight in the blend (0-1)
 * @property {boolean} matchesObjective - Whether this campaign matches currentObjective
 *
 * @typedef {Object} RollupResult
 * @property {number|null} blendedCpmCents
 * @property {number|null} blendedCtrPct
 * @property {number|null} blendedCvrPct
 * @property {number|null} matchedCpaCents - Weighted CPA from same-objective campaigns only
 * @property {number} totalSpendCents
 * @property {number} campaignCount
 * @property {number} matchedObjectiveCount
 * @property {number} totalConversions
 * @property {CampaignBreakdown[]} perCampaign
 * @property {{ low: number, high: number }|null} rangeCpa - Min/max CPA across selections
 * @property {boolean} wideSpread - True if range is wider than 50% of midpoint
 */

/** Recency decay — exponential-ish piecewise. Recent data dominates. */
function recencyWeight(ageDays) {
  if (ageDays <= 30) return 1.0;
  if (ageDays <= 90) return 0.7;
  if (ageDays <= 180) return 0.4;
  if (ageDays <= 365) return 0.2;
  return 0.05;
}

/**
 * Days between now and an ISO timestamp. Returns 60 (mid-decay default) if no date.
 */
function daysSince(isoString) {
  if (!isoString) return 60;
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return 60;
  return Math.max(1, Math.round((Date.now() - ts) / 86400000));
}

/**
 * Build a per-campaign breakdown row from a raw campaign object.
 * Computes derived metrics that aren't always present in Meta's response.
 */
function buildBreakdown(campaign) {
  const ins = campaign?.insights || {};
  const spendCents = ins.spend || 0;
  const impressions = ins.impressions || 0;
  // Meta exposes BOTH "all clicks" (any click on the ad — link clicks, post
  // reactions, page profile clicks, image enlargements, etc.) and link clicks
  // (only clicks that hit a link to your landing page). We use link clicks
  // throughout because that's what actually maps to landing-page traffic and
  // matches what users see in Ads Manager's "CTR (link click-through rate)"
  // column. Falls back to all-clicks when link-click count is missing (very
  // old campaigns without the field).
  const allClicks = ins.clicks || 0;
  const linkClicks = ins.inlineLinkClicks || allClicks;
  const conversions = ins.conversions || 0;

  // Prefer Meta's reported CPM; derive from spend/impressions when missing.
  const cpmCents = ins.cpm > 0
    ? ins.cpm
    : impressions > 0
      ? Math.round((spendCents / impressions) * 1000)
      : null;

  // Link CTR — % of impressions that produced a link click. Lower than the
  // "all clicks" CTR Meta returns by default; matches the metric advertisers
  // actually plan around. If we have neither linkClicks nor a usable
  // impression count, return null.
  const ctrPct = impressions > 0 && linkClicks > 0
    ? Math.round((linkClicks / impressions) * 10000) / 100
    : null;

  // CVR per link click — conversions ÷ link clicks. Internal funnel math
  // stays consistent: impressions × linkCTR = linkClicks, then linkClicks
  // × CVR(per linkClick) = conversions.
  const cvrPct = linkClicks > 0 && conversions > 0
    ? Math.round((conversions / linkClicks) * 10000) / 100
    : null;

  // Cost per RESULT — Meta reports the cost per primary action for this campaign's
  // objective (purchase for SALES, lead for LEADS, link click for TRAFFIC, etc.).
  // Generic naming because the meaning depends on the campaign's objective.
  const costPerResultCents = ins.costPerResult > 0
    ? ins.costPerResult
    : conversions > 0
      ? Math.round(spendCents / conversions)
      : null;

  return {
    id: campaign.id,
    name: campaign.name,
    objective: campaign.objective,
    objectiveRaw: campaign.objectiveRaw,
    updatedTime: campaign.updatedTime || campaign.endTime || null,
    ageDays: daysSince(campaign.updatedTime || campaign.endTime),
    spendCents,
    impressions,
    clicks: allClicks,
    linkClicks,
    conversions,
    costPerResultCents,
    cpmCents,
    ctrPct,
    cvrPct,
  };
}

/**
 * Compute an aggregate ratio across rows: Σ(numerator × recency) / Σ(denominator × recency).
 * This is the only correct way to roll up rate-style metrics like CPM, CTR, CVR.
 *
 * Why not weighted-average-of-per-campaign-rates?
 *   - CPM_i = spend_i / impressions_i × 1000 already contains spend.
 *   - Weighting CPM_i by spend_i then computing Σ(CPM_i × spend_i) / Σ(spend_i)
 *     squares spend in the numerator. High-CPM small-spend campaigns get
 *     overweighted relative to their actual contribution to total cost.
 *   - The honest CPM is total spend ÷ total impressions × 1,000. Period.
 *
 * Recency stays as a multiplier on both numerator and denominator so it
 * properly discounts old data without distorting the ratio.
 *
 * Returns null when total weight is 0 (no usable rows).
 */
function aggregateRatio(rows, getNumerator, getDenominator) {
  let numSum = 0;
  let denSum = 0;
  for (const row of rows) {
    const num = getNumerator(row);
    const den = getDenominator(row);
    if (num == null || den == null || den <= 0) continue;
    const recency = recencyWeight(row.ageDays);
    if (recency <= 0) continue;
    numSum += num * recency;
    denSum += den * recency;
  }
  if (denSum === 0) return null;
  return numSum / denSum;
}


/**
 * Cross-objective upper-funnel dampening. Meta's auction outcomes differ
 * across objectives — Lead-Gen and Sales optimize for different audience
 * subsets, even with the same creative. So when projecting a Sales CPA from
 * Lead-Gen account history, both CPM and CTR should be discounted relative
 * to a same-objective comparison.
 *
 * - CTR: Lead-Gen ads pull "click-prone" audiences (free thing > paid thing),
 *   typically 1.3-1.7× higher than Sales CTR on the same account. Haircut
 *   to ~70% of past value.
 * - CPM: Lead-Gen audiences are typically narrower and more "click-rich",
 *   which can compress CPM via auction selection bias. Pulling that CPM into
 *   a Sales projection underestimates real-auction cost. Haircut to ~70% of
 *   past value (which raises projected CPM, since lower CPM means cheaper
 *   delivery — wait no, multiplying past CPM by 0.7 lowers it. We want the
 *   opposite: raise the projection. Use a 1/0.7 multiplier for CPM.)
 *
 * Both haircuts only apply when the contributing campaigns include
 * non-matching objectives (the cross-objective fallback path).
 */
const CROSS_OBJECTIVE_CTR_DAMPENING = 0.7;
// CPM correction is INVERSE: Lead-Gen CPM tends to UNDERSTATE Sales CPM
// because lead-optimized audiences have higher click rates, making
// impressions cheaper per the auction. Multiply past CPM by 1/0.7 ≈ 1.43
// when projecting Sales from non-Sales history. Conservative direction.
const CROSS_OBJECTIVE_CPM_CORRECTION = 1 / 0.7;

/**
 * @param {Object} args
 * @param {Array} args.campaigns - Campaign objects with insights (from /api/ads/meta/campaigns)
 * @param {string} [args.currentObjective] - Meta objective key for the new campaign (e.g. "OUTCOME_SALES")
 * @returns {RollupResult & { objective: string|null, crossObjective: { cpmCents, ctrPct, totalEvents, contributingCampaigns } | null }}
 */
export function rollupMetricsFromCampaigns({ campaigns, currentObjective } = {}) {
  const valid = (campaigns || []).filter((c) => (c?.insights?.spend || 0) > 0);

  if (valid.length === 0) {
    return {
      objective: currentObjective || null,
      costLabel: costLabelForObjective(currentObjective),
      blendedCpmCents: null,
      blendedCtrPct: null,
      blendedCvrPct: null,
      matchedCostPerResultCents: null,
      totalSpendCents: 0,
      totalMatchedEvents: 0,
      campaignCount: 0,
      matchedObjectiveCount: 0,
      totalConversions: 0,
      perCampaign: [],
      rangeCostPerResult: null,
      wideSpread: false,
      crossObjective: null,
    };
  }

  // 1. Build per-campaign breakdown rows with derived metrics
  const breakdowns = valid.map(buildBreakdown);

  // 2. Tag each row with objective match. Only matching rows contribute to the blend.
  const taggedRows = breakdowns.map((b) => ({
    ...b,
    matchesObjective: !!currentObjective && b.objectiveRaw === currentObjective,
  }));
  const matchedRows = taggedRows.filter((r) => r.matchesObjective);

  // 3. Compute weights ONLY within the matched subset (renormalized to sum to 1)
  const matchedRawWeights = matchedRows.map((b) => recencyWeight(b.ageDays) * b.spendCents);
  const matchedTotalRawWeight = matchedRawWeights.reduce((sum, w) => sum + w, 0);
  const matchedWithWeights = matchedRows.map((r, i) => ({
    ...r,
    weight: matchedTotalRawWeight > 0 ? matchedRawWeights[i] / matchedTotalRawWeight : 0,
  }));

  // Non-matching rows still get a "weight" of 0 for UI display.
  const nonMatchedWithZero = taggedRows
    .filter((r) => !r.matchesObjective)
    .map((r) => ({ ...r, weight: 0 }));
  const allRowsForBreakdown = [...matchedWithWeights, ...nonMatchedWithZero];

  // 4. Blend upper-funnel CPM/CTR + cost-per-result from matching-objective
  //    campaigns ONLY. CVR is intentionally NOT blended from past data —
  //    it's product- and landing-page-specific and not a reliable account
  //    signal. CVR always uses industry benchmarks downstream in
  //    resolveCalibratedMetrics. The blendedCvrPct field stays at null to
  //    preserve the payload shape consumed by buildCalibratedMetricsPayload.
  //
  // Each metric uses its own correct volumetric basis (recency-weighted):
  //   CPM = Σ(spend × recency) / Σ(impressions × recency) × 1000
  //   CTR = Σ(linkClicks × recency) / Σ(impressions × recency) × 100   ← link CTR
  //   CPA = Σ(spend × recency) / Σ(conversions × recency)
  // This matches what advertisers compute by hand from Ads Manager totals.
  const cpmAggregate = aggregateRatio(matchedRows, (r) => r.spendCents, (r) => r.impressions);
  const blendedCpmCents = cpmAggregate != null ? cpmAggregate * 1000 : null;
  const ctrAggregate = aggregateRatio(matchedRows, (r) => r.linkClicks, (r) => r.impressions);
  const blendedCtrPct = ctrAggregate != null ? ctrAggregate * 100 : null;
  const blendedCvrPct = null;
  const matchedCpaCents = aggregateRatio(matchedRows, (r) => r.spendCents, (r) => r.conversions);

  // Sample-size proxies for downstream deviation-dampening confidence.
  // CPM/CTR are rate metrics — impressions is the right denominator; large
  // impression counts mean the rate is well-measured even if spend or
  // conversion counts are small. linkClicks gates CTR more specifically
  // (CTR = linkClicks / impressions; reliability needs both).
  const totalMatchedImpressions = matchedRows.reduce((sum, r) => sum + (r.impressions || 0), 0);
  const totalMatchedLinkClicks = matchedRows.reduce((sum, r) => sum + (r.linkClicks || 0), 0);

  // 5. Range across MATCHING campaigns (uncertainty surface — only meaningful within objective)
  const cprValues = matchedWithWeights.map((r) => r.costPerResultCents).filter((v) => v != null && v > 0);
  let rangeCpa = null;
  let wideSpread = false;
  if (cprValues.length >= 2) {
    const low = Math.min(...cprValues);
    const high = Math.max(...cprValues);
    rangeCpa = { low, high };
    const midpoint = (low + high) / 2;
    wideSpread = midpoint > 0 && (high - low) / midpoint > 0.5;
  }

  // Total events from matching campaigns ONLY — drives the Bayesian half-point.
  // Non-matching campaigns are excluded because their conversions don't represent
  // the same kind of event (a Traffic "conversion" is a click, not a purchase).
  const totalMatchedEvents = matchedWithWeights.reduce((sum, r) => sum + r.conversions, 0);

  // ─ Cross-objective upper-funnel pool ─────────────────────────────────────
  // CPM and CTR are largely creative + audience driven and translate across
  // objectives (a lead-gen ad and a sales ad show on the same impression
  // auction with the same creative-quality signals). Pool them across ALL
  // past campaigns, not just objective matches, so users with mixed history
  // get the benefit of their upper-funnel data instead of falling all the
  // way back to industry medians. CTR gets a 0.7× dampener when contributing
  // campaigns include non-matching objectives (lead-gen CTR > sales CTR by
  // typical pattern), CPM doesn't.
  let crossObjective = null;
  if (taggedRows.length > 0) {
    // Aggregate across ALL rows for upper-funnel pool — recency-weighted
    // total-spend / total-impressions × 1000 for CPM, and analog for CTR.
    const allCpmAggRaw = aggregateRatio(taggedRows, (r) => r.spendCents, (r) => r.impressions);
    const allCpmRaw = allCpmAggRaw != null ? allCpmAggRaw * 1000 : null;
    const allCtrAgg = aggregateRatio(taggedRows, (r) => r.linkClicks, (r) => r.impressions);
    const allCtrRaw = allCtrAgg != null ? allCtrAgg * 100 : null;
    const hasMismatch = taggedRows.some((r) => !r.matchesObjective);
    // Both metrics get cross-objective corrections when contributing campaigns
    // include mismatched objectives. CTR is dampened (lead-gen CTR > sales CTR);
    // CPM is INVERTED — multiplied by 1/0.7 — because lead-optimized audiences
    // tend to have lower CPM than sales-optimized ones, so trusting raw past
    // CPM understates Sales auction cost.
    const allCpm = allCpmRaw != null && hasMismatch
      ? allCpmRaw * CROSS_OBJECTIVE_CPM_CORRECTION
      : allCpmRaw;
    const allCtr = allCtrRaw != null && hasMismatch
      ? allCtrRaw * CROSS_OBJECTIVE_CTR_DAMPENING
      : allCtrRaw;
    if (allCpm != null || allCtr != null) {
      const totalEvents = taggedRows.reduce((s, r) => s + (r.conversions || 0), 0);
      const totalImpressions = taggedRows.reduce((s, r) => s + (r.impressions || 0), 0);
      const totalLinkClicks = taggedRows.reduce((s, r) => s + (r.linkClicks || 0), 0);
      crossObjective = {
        // cpmCents / ctrPct are the CORRECTED values used downstream by
        // resolveCalibratedMetrics for blending. The cross-obj corrections
        // (CPM × 1.43, CTR × 0.7) are projection adjustments — they're not
        // your account's literal numbers.
        cpmCents: allCpm != null ? Math.round(allCpm) : null,
        ctrPct: allCtr != null ? Math.round(allCtr * 100) / 100 : null,
        // Raw aggregates — your account's actual numbers, before any
        // cross-objective projection adjustments. Surfaced in the UI's
        // "Your past" column so users see their real data, not a
        // transformation of it.
        cpmCentsRaw: allCpmRaw != null ? Math.round(allCpmRaw) : null,
        ctrPctRaw: allCtrRaw != null ? Math.round(allCtrRaw * 100) / 100 : null,
        ctrDampened: hasMismatch && allCtrRaw != null,
        cpmCorrected: hasMismatch && allCpmRaw != null,
        totalEvents,
        totalImpressions,
        totalLinkClicks,
        contributingCampaigns: taggedRows.length,
      };
    }
  }

  return {
    objective: currentObjective || null,
    costLabel: costLabelForObjective(currentObjective),
    blendedCpmCents: blendedCpmCents != null ? Math.round(blendedCpmCents) : null,
    blendedCtrPct: blendedCtrPct != null ? Math.round(blendedCtrPct * 100) / 100 : null,
    blendedCvrPct,
    // matchedCostPerResultCents is generic — for SALES it's CPA, for LEADS it's CPL, etc.
    matchedCostPerResultCents: matchedCpaCents != null ? Math.round(matchedCpaCents) : null,
    totalSpendCents: allRowsForBreakdown.reduce((sum, r) => sum + r.spendCents, 0),
    totalMatchedEvents,
    totalMatchedImpressions,
    totalMatchedLinkClicks,
    campaignCount: allRowsForBreakdown.length,
    matchedObjectiveCount: matchedWithWeights.length,
    totalConversions: allRowsForBreakdown.reduce((sum, r) => sum + r.conversions, 0),
    perCampaign: allRowsForBreakdown,
    // rangeCostPerResult is the spread across matching campaigns' cost-per-result
    rangeCostPerResult: rangeCpa,
    wideSpread,
    crossObjective,
  };
}
