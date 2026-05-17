/**
 * Translate a BudgetRecommendation (from computeBudgetRecommendation) into a
 * unified projection payload the plan brief can render directly.
 *
 * Founder-view fields:
 *   - per_sale: gross / cpa / net per sale + verdict (healthy/tight/underwater)
 *   - plan_level: total spend → sales range → contribution range
 *
 * Trust + drill-in fields:
 *   - cpm_range / ctr_range / cvr_range — present when the source carries them
 *     (funnel_estimator + relevance_matched_funnel); null for point-CPA sources
 *   - source / source_label / source_attribution / confidence
 *   - sources[]: cited references (funnel_estimator only); empty for past-data
 *   - reasoning / caveats from the underlying source when present
 *
 * Returns null when the recommendation has no projection at all.
 */

const FORCED_DECLINE_VERDICT = ["no_projection", "missing"];

/**
 * Friendly label for the `projected_source` enum. Surfaces in the disclosure
 * header so the founder knows where the numbers came from in plain language.
 */
function sourceLabelFor(source) {
  switch (source) {
    case "funnel_estimator_sourced":
      return "Industry data with cited sources";
    case "funnel_estimator_grounded":
      return "Industry data with web-fetched sources";
    case "relevance_matched_funnel":
      return "Past campaign performance";
    case "relevance_matched_partial":
      return "Past campaign performance plus industry data";
    case "layer_0_product_learnings":
      return "Past Blot campaigns on this product";
    case "layer_2_blot_network":
      return "Blot platform benchmarks for this segment";
    case "calibrated_past_campaigns":
      return "Calibrated past campaign data";
    case "benchmarks_funnel":
    case "benchmarks_published_cpa":
      return "Published industry benchmarks";
    default:
      return "Projection";
  }
}

/**
 * One-sentence attribution line. Falls back to the source label when the rec
 * doesn't carry source-specific context.
 */
function attributionFor(rec) {
  if (!rec) return null;
  if (rec.funnel_estimate?.reasoning) {
    const trimmed = String(rec.funnel_estimate.reasoning).trim();
    if (trimmed) return trimmed.split(/\n/)[0].slice(0, 280);
  }
  if (rec.projected_source === "relevance_matched_funnel") {
    const count = rec.relevance_match?.matched_ad_sets?.length || 0;
    if (count > 0) return `Aggregated from ${count} of your past ad sets that match this product and audience.`;
  }
  if (rec.projected_source === "relevance_matched_partial") {
    return "Blends your past CPM and CTR with industry conversion-rate data for this product.";
  }
  if (rec.projected_source === "layer_0_product_learnings") {
    return "Aggregated from past Blot campaigns Blot has run on this exact product.";
  }
  if (rec.projected_source === "layer_2_blot_network") {
    return "Median CPA across Blot campaigns in this product and audience segment.";
  }
  return sourceLabelFor(rec.projected_source);
}

/**
 * Pull cpm/ctr/cvr ranges from the recommendation by source type. Returns
 * `null` for each metric the source doesn't carry (point-CPA sources return
 * all-null; partial sources may return a CVR-only range).
 *
 * Shape per metric: { low, mid, high } in the metric's native units (cents
 * for cpm, percent for ctr/cvr).
 */
function extractRanges(rec) {
  if (!rec) return { cpm: null, ctr: null, cvr: null };

  // Funnel estimator (sourced + grounded) — full triple, native shape.
  if (rec.funnel_estimate
    && !rec.funnel_estimate.declined
    && rec.funnel_estimate.cpm_cents
    && rec.funnel_estimate.ctr_pct
    && rec.funnel_estimate.cvr_pct
  ) {
    const fe = rec.funnel_estimate;
    return {
      cpm: { low: fe.cpm_cents.low, mid: fe.cpm_cents.mid, high: fe.cpm_cents.high },
      ctr: { low: fe.ctr_pct.low,   mid: fe.ctr_pct.mid,   high: fe.ctr_pct.high },
      cvr: { low: fe.cvr_pct.low,   mid: fe.cvr_pct.mid,   high: fe.cvr_pct.high },
    };
  }

  // Relevance match (full funnel) — aggregate p25/median/p75 across the
  // matched ad sets' actual performance. Same data the cascade used to
  // anchor the projection.
  if (rec.projected_source === "relevance_matched_funnel"
    && rec.relevance_match?.matched_ad_sets?.length
  ) {
    const matched = rec.relevance_match.matched_ad_sets
      .filter((m) => m.role === "cpm_ctr_cvr" && m.weight > 0)
      .map((m) => m.performance || m)
      .filter((p) => p?.cpm_cents != null && p?.ctr_pct != null && p?.cvr_pct != null);

    // The relevanceMatcher output usually carries performance on the parent
    // pastAdSets; if matches don't carry it directly, no per-stage breakdown
    // is available — caller will fall back to point-CPA display.
    if (matched.length === 0) return { cpm: null, ctr: null, cvr: null };

    const cpms = matched.map((p) => p.cpm_cents).sort((a, b) => a - b);
    const ctrs = matched.map((p) => p.ctr_pct).sort((a, b) => a - b);
    const cvrs = matched.map((p) => p.cvr_pct).sort((a, b) => a - b);

    return {
      cpm: { low: percentile(cpms, 25), mid: percentile(cpms, 50), high: percentile(cpms, 75) },
      ctr: { low: percentile(ctrs, 25), mid: percentile(ctrs, 50), high: percentile(ctrs, 75) },
      cvr: { low: percentile(cvrs, 25), mid: percentile(cvrs, 50), high: percentile(cvrs, 75) },
    };
  }

  // Point-CPA sources (layer_0, layer_2, calibrated, published-cpa) — no
  // per-stage breakdown is available. Per-sale + plan-level math still works
  // from projected_cpa_range_cents.
  return { cpm: null, ctr: null, cvr: null };
}

function percentile(sortedArr, p) {
  if (!sortedArr.length) return null;
  const idx = (p / 100) * (sortedArr.length - 1);
  const low = Math.floor(idx);
  const high = Math.ceil(idx);
  if (low === high) return sortedArr[low];
  const fraction = idx - low;
  return sortedArr[low] * (1 - fraction) + sortedArr[high] * fraction;
}

/**
 * Compute per-sale economics from projected_cpa_range + AOV + margin.
 * Verdict thresholds:
 *   - healthy:    net at the WORST end (high CPA) is > 0
 *   - tight:      net at the worst end is ≤ 0 but net at the best end > 0
 *   - underwater: net at the best end is ≤ 0
 */
function computePerSale({ cpaRange, aovCents, marginPercent, breakEvenCpaCents, targetCpaCents }) {
  if (!cpaRange || aovCents == null || marginPercent == null) return null;
  const grossPerSaleCents = Math.round(aovCents * (marginPercent / 100));
  const netLowCents = grossPerSaleCents - cpaRange.high;     // worst case for the founder
  const netHighCents = grossPerSaleCents - cpaRange.low;     // best case
  let verdict;
  if (netLowCents > 0) verdict = "healthy";
  else if (netHighCents > 0) verdict = "tight";
  else verdict = "underwater";
  return {
    aov_cents: aovCents,
    margin_percent: marginPercent,
    gross_per_sale_cents: grossPerSaleCents,
    cpa_low_cents: cpaRange.low,
    cpa_high_cents: cpaRange.high,
    net_low_cents: netLowCents,
    net_high_cents: netHighCents,
    break_even_cpa_cents: breakEvenCpaCents,
    target_cpa_cents: targetCpaCents,
    verdict,
  };
}

/**
 * Compute plan-level rollup from total spend + cpa range + per-sale net.
 * Sales count uses CPA inversely (low CPA → more sales). Contribution pairs
 * worst-with-worst and best-with-best so the range stays honest.
 */
function computePlanLevel({ cpaRange, perSale, dailyBudgetCents, durationDays }) {
  if (!cpaRange || !dailyBudgetCents || !durationDays) return null;
  const totalSpendCents = dailyBudgetCents * durationDays;
  const salesLow = Math.floor(totalSpendCents / cpaRange.high);
  const salesHigh = Math.floor(totalSpendCents / cpaRange.low);
  let contributionLowCents = null;
  let contributionHighCents = null;
  if (perSale) {
    contributionLowCents = salesLow * perSale.net_low_cents;
    contributionHighCents = salesHigh * perSale.net_high_cents;
  }
  return {
    daily_budget_cents: dailyBudgetCents,
    duration_days: durationDays,
    total_spend_cents: totalSpendCents,
    sales_low: salesLow,
    sales_high: salesHigh,
    contribution_low_cents: contributionLowCents,
    contribution_high_cents: contributionHighCents,
  };
}

/**
 * Flatten the funnel-estimator's per-metric source arrays into a single
 * `{ kind, name, year, note }[]` list for the disclosure. Returns [] for
 * sources that don't carry citations (past-data sources).
 */
function flattenSources(rec) {
  const fe = rec?.funnel_estimate;
  if (!fe || fe.declined) return [];
  const out = [];
  for (const kind of ["cpm_cents", "ctr_pct", "cvr_pct"]) {
    const sources = fe[kind]?.sources || [];
    for (const s of sources) {
      out.push({
        kind: kind.replace(/_(cents|pct)$/, ""),
        name: s.name,
        year: s.year,
        note: s.note || null,
      });
    }
  }
  return out;
}

/**
 * Main translator.
 *
 * @param {Object} budgetRec - BudgetRecommendation from computeBudgetRecommendation
 * @param {Object} ctx
 * @param {number|null} ctx.aovCents
 * @param {number|null} ctx.marginPercent
 * @param {number|null} ctx.dailyBudgetCents
 * @param {number|null} ctx.durationDays
 * @returns {Object|null} unified projection payload, or null when no projection resolved
 */
export function normalizeProjectionToBands(budgetRec, ctx = {}) {
  if (!budgetRec) return null;
  if (FORCED_DECLINE_VERDICT.includes(budgetRec.verdict) && budgetRec.projected_cpa_range_cents == null) {
    // verdict === "missing" still has a projection (user just hasn't stated
    // budget). Only return null when there's truly no projection to surface.
    if (budgetRec.verdict === "no_projection") return null;
  }
  const cpaRange = budgetRec.projected_cpa_range_cents;
  if (!cpaRange) return null;

  const ranges = extractRanges(budgetRec);
  const perSale = computePerSale({
    cpaRange,
    aovCents: ctx.aovCents ?? budgetRec.aov_cents ?? null,
    marginPercent: ctx.marginPercent ?? budgetRec.margin_pct ?? null,
    breakEvenCpaCents: budgetRec.break_even_cpa_cents,
    targetCpaCents: budgetRec.target_cpa_cents,
  });
  const planLevel = computePlanLevel({
    cpaRange,
    perSale,
    dailyBudgetCents: ctx.dailyBudgetCents ?? null,
    durationDays: ctx.durationDays ?? null,
  });

  return {
    cpm_range: ranges.cpm,
    ctr_range: ranges.ctr,
    cvr_range: ranges.cvr,
    projected_cpa_range_cents: { low: cpaRange.low, high: cpaRange.high, mid: cpaRange.mid ?? null },
    per_sale: perSale,
    plan_level: planLevel,
    source: budgetRec.projected_source,
    source_label: sourceLabelFor(budgetRec.projected_source),
    source_attribution: attributionFor(budgetRec),
    confidence: budgetRec.projected_confidence || "low",
    sources: flattenSources(budgetRec),
    reasoning: budgetRec.funnel_estimate?.reasoning || null,
    caveats: budgetRec.funnel_estimate?.caveats || [],
  };
}

/**
 * Translate the unified payload into the legacy `expected_funnel_bands`
 * shape (3 stages: impression, click, purchase) so the analyzer +
 * V5FunnelTable readers keep working without changes. Returns [] when no
 * per-stage data is available.
 *
 * Per-stage attribution_text comes from the unified source label so the
 * existing funnel chart still tells the founder where the number came from.
 */
export function bandsFromUnified(unified, { dailyBudgetCents, durationDays } = {}) {
  if (!unified) return [];
  const { cpm_range, ctr_range, cvr_range, source, source_label, confidence } = unified;
  if (!cpm_range && !ctr_range && !cvr_range) return [];
  const layer = source === "relevance_matched_funnel" ? "L1"
    : source === "relevance_matched_partial" ? "L1"
    : source === "layer_0_product_learnings" ? "L1"
    : source === "layer_2_blot_network" ? "L3"
    : "L7";
  const layerName = source || "unknown";
  const attribution = source_label || "Projection";
  const bands = [];

  if (cpm_range && dailyBudgetCents && durationDays) {
    const horizonSpendCents = dailyBudgetCents * durationDays;
    const lowImp = Math.round((horizonSpendCents / cpm_range.high) * 1000);
    const highImp = Math.round((horizonSpendCents / cpm_range.low) * 1000);
    bands.push({
      stage: "impression",
      low_pct: null, high_pct: null,
      low_count: lowImp, high_count: highImp, value_kind: "count",
      source: { layer, layer_name: layerName, attribution_text: attribution, evidence_link: null },
      confidence,
      data_volume: {},
      requires: [],
    });
  }
  if (ctr_range) {
    bands.push({
      stage: "click",
      low_pct: ctr_range.low, high_pct: ctr_range.high,
      source: { layer, layer_name: layerName, attribution_text: attribution, evidence_link: null },
      confidence,
      data_volume: {},
      requires: ["impression"],
    });
  }
  if (cvr_range) {
    bands.push({
      stage: "purchase",
      low_pct: cvr_range.low, high_pct: cvr_range.high,
      source: { layer, layer_name: layerName, attribution_text: attribution, evidence_link: null },
      confidence,
      data_volume: {},
      requires: ["click"],
    });
  }
  return bands;
}

// Exported for tests
export const __test__ = { extractRanges, computePerSale, computePlanLevel, percentile, sourceLabelFor };
