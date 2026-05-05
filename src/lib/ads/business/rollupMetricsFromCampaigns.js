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

export function dampeningFactor(deviation) {
  if (deviation <= 1.5) return 1.0;     // within 50%: trust fully
  if (deviation <= 2.5) return 0.8;     // 1.5-2.5x: mild haircut
  if (deviation <= 4) return 0.5;       // 2.5-4x: half trust
  return 0.25;                           // > 4x: extreme — almost certainly anomalous
}

/**
 * Bayesian blend of one metric: past × weight + industry × (1 - weight),
 * where weight is the basePastWeight reduced by directional dampening.
 *
 * Returns the blended value AND the effective past weight (for UI transparency).
 * If past is null, returns industry. If industry is null, returns past.
 * If both are null, returns null.
 */
export function blendMetric({ pastValue, industryValue, basePastWeight }) {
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
  const dampening = dampeningFactor(dev);
  const effectiveWeight = basePastWeight * dampening;
  const blended = pastValue * effectiveWeight + industryValue * (1 - effectiveWeight);
  return { value: blended, effectivePastWeight: effectiveWeight };
}

/**
 * Resolve CPM/CTR/CVR via Bayesian blending of past calibration with industry.
 * Single source of truth — used by prefillPlanFields and proposePlanDocument.
 * See full docs in prefillPlanFields.resolveMetrics caller.
 *
 * Layer-aware blending (2026-05-05):
 *   Upper-funnel (CPM, CTR): pulls from cross-objective pool when no
 *     objective-matched data exists, since these metrics are largely creative
 *     + audience driven and translate across objectives (CTR with 0.7× dampen
 *     applied at rollup time when sources are mixed).
 *   Lower-funnel (CVR, costPerResult): strict objective match only — these
 *     literally measure different events per objective.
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

  // Past-only path (no industry to blend against — rare)
  if (hasMatchedPast && industry.cpmCents == null) {
    return {
      cpmCents: planCalibrated.meta_cpm_cents,
      ctrPct: planCalibrated.meta_ctr_pct,
      cvrPct: planCalibrated.meta_cvr_pct,
      source: "past_campaigns",
      pastWeight: 1.0,
    };
  }

  // No matching-objective past data — try cross-objective upper funnel before
  // falling all the way back to industry. CVR / costPerResult stay industry
  // because lower-funnel rates aren't portable across objectives.
  if (!hasMatchedPast) {
    if (hasCrossObjUpperFunnel && industry.cpmCents != null) {
      const upperEvents = crossObj.total_events || 0;
      const upperWeight = bayesianPastWeight(upperEvents);
      const cpm = blendMetric({
        pastValue: crossObj.cpm_cents,
        industryValue: industry.cpmCents,
        basePastWeight: upperWeight,
      });
      const ctr = blendMetric({
        pastValue: crossObj.ctr_pct,
        industryValue: industry.ctrPct,
        basePastWeight: upperWeight,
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
      };
    }
    if (industry.cpmCents != null) {
      return { ...industry, source: "industry_benchmark", pastWeight: 0 };
    }
    return { cpmCents: null, ctrPct: null, cvrPct: null, source: "none", pastWeight: 0 };
  }

  // Bayesian blend path — matching objective. CVR uses matched events as
  // half-point. CPM / CTR get the matched data primarily but a small
  // additional cross-objective contribution when matched volume is thin.
  const totalEvents = planCalibrated.total_events || 0;
  const basePastWeight = bayesianPastWeight(totalEvents);

  const cpm = blendMetric({
    pastValue: planCalibrated.meta_cpm_cents,
    industryValue: industry.cpmCents,
    basePastWeight,
  });
  const ctr = blendMetric({
    pastValue: planCalibrated.meta_ctr_pct,
    industryValue: industry.ctrPct,
    basePastWeight,
  });
  const cvr = blendMetric({
    pastValue: planCalibrated.meta_cvr_pct,
    industryValue: industry.cvrPct,
    basePastWeight,
  });

  const maxEffectiveWeight = Math.max(
    cpm.effectivePastWeight, ctr.effectivePastWeight, cvr.effectivePastWeight
  );
  let source;
  if (maxEffectiveWeight >= 0.7) source = "past_campaigns";
  else if (maxEffectiveWeight >= 0.1) source = "blend";
  else source = "industry_benchmark";

  return {
    cpmCents: cpm.value != null ? Math.round(cpm.value) : null,
    ctrPct: ctr.value != null ? Math.round(ctr.value * 100) / 100 : null,
    cvrPct: cvr.value != null ? Math.round(cvr.value * 100) / 100 : null,
    source,
    pastWeight: Math.round(maxEffectiveWeight * 100) / 100,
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
    total_spend_cents: rollup.perCampaign
      .filter((c) => c.matchesObjective)
      .reduce((sum, c) => sum + c.spendCents, 0),
    // Cross-objective upper-funnel pool — used when no matching-objective
    // past data exists, so users with mixed history still benefit from
    // their CPM/CTR signal instead of falling back to industry medians.
    cross_objective: rollup.crossObjective ? {
      cpm_cents: rollup.crossObjective.cpmCents,
      ctr_pct: rollup.crossObjective.ctrPct,
      ctr_dampened: !!rollup.crossObjective.ctrDampened,
      total_events: rollup.crossObjective.totalEvents,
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
 * Output: weighted-average CPM/CTR/CVR, plus a per-campaign breakdown for UI
 *   display and a range of CPA values across selections.
 *
 * STRICT OBJECTIVE MATCHING (changed from earlier "portable signals" approach):
 *   CPM, CTR, and CVR all encode objective-specific algorithm behavior:
 *     - CTR is inflated by Click-optimized delivery (Meta serves to click-prone
 *       people; same creative would get lower CTR under Sales optimization)
 *     - CVR's denominator literally means a different event per objective
 *       (purchase for Sales, lead for Leads, landing-page-view for Traffic)
 *     - CPM is partially portable but still affected by audience targeting
 *       differences across objectives
 *   So we ONLY blend from past campaigns whose objective matches the current
 *   campaign's objective. Non-matching campaigns are kept in the breakdown for
 *   UI display (full transparency) but excluded from the blend. Users with no
 *   matching past data fall back to industry benchmarks.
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
  const clicks = ins.clicks || 0;
  const conversions = ins.conversions || 0;

  // Prefer Meta's reported values; derive from raw counts when missing.
  const cpmCents = ins.cpm > 0
    ? ins.cpm
    : impressions > 0
      ? Math.round((spendCents / impressions) * 1000)
      : null;

  // ins.ctr is already a percent (e.g. 1.8 for 1.8%). Derive from clicks/impressions if missing.
  const ctrPct = ins.ctr > 0
    ? ins.ctr
    : impressions > 0
      ? Math.round((clicks / impressions) * 10000) / 100
      : null;

  // CVR isn't reported directly — derive from conversions/clicks.
  const cvrPct = clicks > 0 && conversions > 0
    ? Math.round((conversions / clicks) * 10000) / 100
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
    clicks,
    conversions,
    costPerResultCents,
    cpmCents,
    ctrPct,
    cvrPct,
  };
}

/**
 * Compute a weighted average across rows for a given metric, with normalization.
 * Skips rows where the metric is null or weight is 0.
 *
 * @param {Array<{weight: number}>} rows - Rows with a normalized weight
 * @param {(row: any) => number|null} extract - How to get the metric from a row
 * @returns {number|null}
 */
function weightedAverage(rows, extract) {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const row of rows) {
    const value = extract(row);
    if (value == null || row.weight <= 0) continue;
    weightedSum += value * row.weight;
    totalWeight += row.weight;
  }
  if (totalWeight === 0) return null;
  return weightedSum / totalWeight;
}

/**
 * Cross-objective upper-funnel dampening. CTR is the ONE upper-funnel metric
 * that's mildly objective-sensitive: lead-gen ads tend to have higher CTR
 * than sales ads (free thing vs paid thing), so pulling cross-objective CTR
 * into a Sales projection requires a haircut. CPM, hook rate, and LPV rate
 * are creative/audience driven and translate cleanly across objectives.
 */
const CROSS_OBJECTIVE_CTR_DAMPENING = 0.7;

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

  // 4. Blend CPM/CTR/CVR/cost-per-result from matching-objective campaigns ONLY.
  //    These metrics are objective-specific (see file header).
  const blendedCpmCents = weightedAverage(matchedWithWeights, (r) => r.cpmCents);
  const blendedCtrPct = weightedAverage(matchedWithWeights, (r) => r.ctrPct);
  const blendedCvrPct = weightedAverage(matchedWithWeights, (r) => r.cvrPct);
  const matchedCpaCents = weightedAverage(matchedWithWeights, (r) => r.costPerResultCents);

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
    // Re-weight across ALL rows for upper-funnel pool — every campaign
    // contributes by recency × spend. Renormalized to sum to 1.
    const allRawWeights = taggedRows.map((b) => recencyWeight(b.ageDays) * b.spendCents);
    const allTotalRaw = allRawWeights.reduce((s, w) => s + w, 0);
    if (allTotalRaw > 0) {
      const allWeighted = taggedRows.map((r, i) => ({
        ...r,
        weight: allRawWeights[i] / allTotalRaw,
      }));
      const allCpm = weightedAverage(allWeighted, (r) => r.cpmCents);
      const allCtrRaw = weightedAverage(allWeighted, (r) => r.ctrPct);
      const hasMismatch = allWeighted.some((r) => !r.matchesObjective);
      const allCtr = allCtrRaw != null && hasMismatch
        ? allCtrRaw * CROSS_OBJECTIVE_CTR_DAMPENING
        : allCtrRaw;
      const totalEvents = allWeighted.reduce((s, r) => s + (r.conversions || 0), 0);
      crossObjective = {
        cpmCents: allCpm != null ? Math.round(allCpm) : null,
        ctrPct: allCtr != null ? Math.round(allCtr * 100) / 100 : null,
        ctrDampened: hasMismatch && allCtrRaw != null,
        totalEvents,
        contributingCampaigns: allWeighted.length,
      };
    }
  }

  return {
    objective: currentObjective || null,
    costLabel: costLabelForObjective(currentObjective),
    blendedCpmCents: blendedCpmCents != null ? Math.round(blendedCpmCents) : null,
    blendedCtrPct: blendedCtrPct != null ? Math.round(blendedCtrPct * 100) / 100 : null,
    blendedCvrPct: blendedCvrPct != null ? Math.round(blendedCvrPct * 100) / 100 : null,
    // matchedCostPerResultCents is generic — for SALES it's CPA, for LEADS it's CPL, etc.
    matchedCostPerResultCents: matchedCpaCents != null ? Math.round(matchedCpaCents) : null,
    totalSpendCents: allRowsForBreakdown.reduce((sum, r) => sum + r.spendCents, 0),
    totalMatchedEvents,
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
