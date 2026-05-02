/**
 * Margin-tier decision playbook — DRAFT (2026-05-01).
 *
 * Drop-in candidate for playbooks/marginTierPlaybook.js. NOT yet hooked into the
 * four decision sites it covers. See .claude/research/2026-margin-tier-decision-rules.md
 * for research findings, citation footnotes, gaps, and confidence reasoning.
 *
 * Scope — four decision sites where margin tier should fire:
 *
 *   1. computeOptimizationEventCascade  — required-events multiplier per tier.
 *   2. computeAdSetCount / sample-size  — evaluation-event floor per tier.
 *   3. profitabilityCheck verdict       — green/red ROAS buffer per tier.
 *   4. kill threshold                   — CPA-drift % and zero-purchase-spend per tier.
 *
 * Confidence philosophy:
 *   - "high" = direct 2026 source publishes the number
 *   - "moderate" = 2026 source publishes a related number, per-tier breakdown is
 *     interpolated from the cited range
 *   - "low" = no published source by margin tier; rule is reasoning-from-economics
 *     (break-even ROAS, statistical-power, contribution-margin math). Flag in UI.
 *
 * v5 architecture mapping (BLOT-V5-ARCHITECTURE.md):
 *   - section 3 expected_unit_economics.margin_percent feeds in via marginTierBracket().
 *   - section 8 multi-ad-set unlock at daily budget >= 3x learning floor — this playbook
 *     does not change the learning floor itself, only the per-tier evaluation count.
 *   - section 10/11 kill/scale signals — this playbook supplies the per-tier thresholds.
 *   - section 12 CPA tolerance band — this playbook supplies the verdict cutoffs.
 *
 * NOT WRITTEN:
 *   - Creative strategy by margin (no consensus in 2026 literature, defer).
 *   - Per-industry x per-margin-tier interaction (no source cross-cuts these).
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-05-01",
  nextReviewDue: "2026-08-01",
  sources: [
    { id: 1, name: "Meta Business Help Center — About the Learning Phase", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-05-01" },
    { id: 2, name: "AdStellar 2026 — Meta Ads Learning Phase Struggles", url: "https://www.adstellar.ai/blog/meta-ads-learning-phase-struggles", accessed: "2026-05-01" },
    { id: 3, name: "Cometly 2026 — Facebook Ads Learning Phase Stuck", url: "https://www.cometly.com/post/facebook-ads-learning-phase-stuck", accessed: "2026-05-01" },
    { id: 4, name: "Modern Marketing Institute 2026 — Exit Meta Learning Phase Fast", url: "https://www.modernmarketinginstitute.com/blog/how-to-exit-the-meta-ads-learning-phase-fast-and-start-scaling-profitably-in-2026", accessed: "2026-05-01" },
    { id: 5, name: "Foundry CRO 2026 — ROAS Benchmarks + Break-Even Calculator", url: "https://foundrycro.com/blog/roas-benchmarks-by-industry-2026/", accessed: "2026-05-01" },
    { id: 6, name: "Top Growth Marketing 2026 — ROAS Calculator", url: "https://topgrowthmarketing.com/tools/roas-calculator/", accessed: "2026-05-01" },
    { id: 7, name: "Eightx 2026 — Break-Even ROAS Calculator + DTC Gross Margin SEC Data", url: "https://eightx.co/tools/break-even-roas-calculator", accessed: "2026-05-01" },
    { id: 8, name: "Promarketer 2026 — Break Even ROAS Calculator", url: "https://www.promarketer.ca/calculators/break-even-roas-calculator", accessed: "2026-05-01" },
    { id: 9, name: "Coinis 2026 — When to Kill a Meta Ad", url: "https://coinis.com/blog/when-to-kill-meta-ads-decision-framework", accessed: "2026-05-01" },
    { id: 10, name: "Lebesgue — ATC Rate Benchmarks for Facebook Ads", url: "https://lebesgue.io/facebook-ads/add-to-cart-rate-benchmarks-a-closer-look-at-facebook-ads", accessed: "2026-05-01" },
    { id: 11, name: "Wayflyer 2026 — Contribution Margin Guide", url: "https://wayflyer.com/blog/contribution-margin-over-revenue", accessed: "2026-05-01" },
    { id: 13, name: "OptiFOX 2026 — Meta Ads Best Practices Advantage+", url: "https://optifox.in/blog/meta-ads-best-practices-2026/", accessed: "2026-05-01" },
    { id: 14, name: "Wonderful 2026 — Meta Ads Learning Phase 50 Conversions Per Week", url: "https://www.usewonderful.com/blog/meta-ads-learning-phase-50-conversions-per-week-help-center", accessed: "2026-05-01" },
    { id: 15, name: "Triple Whale 2025/26 — Rules Engine", url: "https://www.triplewhale.com/blog/rules-engine-explained", accessed: "2026-05-01" },
    { id: 16, name: "AdAmigo 2026 — Automated Campaign Pausing", url: "https://www.adamigo.ai/blog/ultimate-guide-to-automated-campaign-pausing-in-meta-ads", accessed: "2026-05-01" },
    { id: 20, name: "Adligator 2026 — Meta Advantage+ Shopping Setup", url: "https://adligator.com/blog/meta-advantage-plus-shopping-campaigns-guide", accessed: "2026-05-01" },
  ],
  valuesToVerify: [
    "OPTIMIZATION_EVENT_DECISION_TABLE",
    "LEARNING_FLOOR_BY_MARGIN",
    "PROFITABILITY_VERDICT_THRESHOLDS_BY_MARGIN",
    "KILL_THRESHOLD_DRIFT_BY_MARGIN",
  ],
  confidenceLegend: {
    high: "Direct 2026 source publishes the number; consistent across 2+ sources.",
    moderate: "2026 source publishes a related number; per-tier breakdown is interpolated from cited range.",
    low: "No published source by margin tier. Rule is internally derived from break-even ROAS or statistical-power math. Flag in UI.",
  },
};

// ---------------------------------------------------------------------------
// MARGIN TIER thresholds (mirror src/lib/ads/business/marginTierBracket.js).
// Documented here so this file is self-contained for review.
// ---------------------------------------------------------------------------
export const MARGIN_TIER_THRESHOLDS = {
  HIGH_FLOOR_PCT: 50, // >= 50% gross margin
  MID_FLOOR_PCT: 25,  // 25 <= margin < 50
  // LOW = anything below MID_FLOOR_PCT
  source: 7, // Eightx 2026 (DTC gross margin SEC data: median 57%, p25 46%, p75 64%)
  confidence: "high",
};

// ---------------------------------------------------------------------------
// DECISION SITE 1 — Optimization event choice by margin.
//
// The base 50-events/week threshold is FACT (Meta) [^1]. Per-tier multiplier
// is internally derived from cost-of-false-positive math (no published source
// conditions optimization event on margin).
//
// How to use: requiredWeeklyEvents = 50 * tierMultiplier. If projected weekly
// Purchases at target_cpa < required, step down the ladder one rung.
// ---------------------------------------------------------------------------
export const OPTIMIZATION_EVENT_DECISION_TABLE = {
  // Base ladder ratios (events per Purchase) — used regardless of tier
  ladder: {
    PURCHASE_TO_PURCHASE: 1,
    ATC_TO_PURCHASE: 4.5,         // Lebesgue [^10]: ATC 7.2% / Purchase 1.6% ~= 4.5
    VIEW_CONTENT_TO_PURCHASE: 30, // LPV 65% / Purchase 1.6% ~= 30 (research section 3.1 in markdown)
    LINK_CLICK_TO_PURCHASE: 60,   // CTR 2.2% / CVR 1.6% click-to-purchase ~= 60 link-clicks per purchase
    source: 10,
    confidence: "moderate", // Lebesgue is HIGH for ATC; LPV ratio is interpolated from blended funnel
  },

  // Per-tier required-events multiplier (multiply by 50 to get weekly target)
  required_events_multiplier_by_tier: {
    HIGH: { multiplier: 1.0, weekly_required: 50, source: 1, confidence: "high",
            reasoning: "Meta's published 50/week floor [^1]. HIGH-margin products absorb normal in-learning CPA drift without profit destruction." },
    MID:  { multiplier: 1.2, weekly_required: 60, source: null, confidence: "low",
            reasoning: "Internally derived. 20% buffer above Meta floor — reduces false-positive winners on a thinner margin where each false-positive costs more in scale phase." },
    LOW:  { multiplier: 1.5, weekly_required: 75, source: null, confidence: "low",
            reasoning: "Internally derived. 50% buffer — 30% in-learning CPA drift on a 20%-margin product is profit-destroying [^4][^9]; stepping down to ATC one tier sooner reduces wasted learning-phase spend." },
  },

  // Daily budget anchors from Modern Marketing Institute [^4] — for sanity-check
  // when picking the optimization event. Match against (CPA, daily budget) to
  // confirm the cascade chose a sensible event.
  budget_cpa_anchors_modern_marketing_institute: {
    "$5-15 CPA": { daily_budget_min: 50, daily_budget_max: 75, recommended_event: "PURCHASE", source: 4 },
    "$15-40 CPA": { daily_budget_min: 100, daily_budget_max: 150, recommended_event: "PURCHASE_OR_ATC", source: 4 },
    "$40-100 CPA": { daily_budget_min: 200, daily_budget_max: 400, recommended_event: "PURCHASE_OR_ATC", source: 4 },
    "$100+ CPA": { daily_budget_min: null, daily_budget_max: null, recommended_event: "ATC_OR_INITIATE_CHECKOUT", source: 4 },
  },

  notes: "For Advantage+ Shopping Campaigns (ASC, default in 2026 [^13]), Meta hides the optimization-event choice. This rule applies only to manually-structured campaigns. ASC always optimizes for purchase value.",
};

// ---------------------------------------------------------------------------
// DECISION SITE 2 — Learning-floor event count by margin.
//
// The base learning_floor budget formula is unchanged: target_cpa * 50 / 7.
// What changes per tier is the EVALUATION event count required before
// declaring a winner or running a kill decision (statistical-power gate).
// ---------------------------------------------------------------------------
export const LEARNING_FLOOR_BY_MARGIN = {
  HIGH: {
    weekly_events_required: 50,
    min_events_before_winner_declared: 50,
    min_events_before_kill_decision: 50,
    source: 1,
    confidence: "high",
    reasoning: "Meta's standard 50/week [^1]. HIGH-margin tolerates normal noise.",
  },
  MID: {
    weekly_events_required: 50, // budget floor unchanged
    min_events_before_winner_declared: 60,
    min_events_before_kill_decision: 60,
    source: null,
    confidence: "low",
    reasoning: "Internally derived. 20% inflation on evaluation events — false-positive winners cost more when scale-phase margin is thinner.",
  },
  LOW: {
    weekly_events_required: 50, // budget floor unchanged
    min_events_before_winner_declared: 75,
    min_events_before_kill_decision: 75,
    source: null,
    confidence: "low",
    reasoning: "Internally derived. 50% inflation — at <25% margin, each false-positive winner that fails in scale phase consumes a much larger fraction of project profit.",
  },
  notes: "Budget floor (target_cpa * 50 / 7) does not change by tier — Meta's algorithm doesn't see margin. What changes is downstream evaluation rigor before committing more budget. Advantage+ Shopping Campaigns hide event-level evaluation and may not respect these multipliers.",
};

// ---------------------------------------------------------------------------
// DECISION SITE 3 — Profitability verdict thresholds by margin.
//
// Break-even ROAS = 1 / margin_decimal (FACT [^5][^6][^7][^8]).
// Per-tier buffers above/below break-even are derived from:
//   - Foundry CRO 2026 [^5]: "2x break-even = healthy target" (+100% buffer rule of thumb)
//   - TGM 2026 [^6]: "Target = BE * (1 + 25%)" (+25% buffer)
//   - Promarketer 2026 [^8]: "low-margin brands may need 8x ROAS"
//   - Adligator 2026 [^20]: "low-margin products (20-30%) may need 5x-8x"
//
// We pick CONSERVATIVE values that preserve the existing v1 buffer for HIGH
// (so HIGH brands aren't disrupted) and tighten progressively for MID/LOW.
// ---------------------------------------------------------------------------
export const PROFITABILITY_VERDICT_THRESHOLDS_BY_MARGIN = {
  HIGH: {
    green_buffer_pct: 0.15, // green if projectedRoas >= breakEvenRoas * 1.15
    red_buffer_pct: 0.15,   // red if projectedRoas < breakEvenRoas * 0.85
    source: 6,
    confidence: "high",
    reasoning: "Existing Blot v1 logic preserved. HIGH margin (>=50%) absorbs verdict slop — break-even is already low (<=2.0x ROAS) so 15% buffer = small absolute gap.",
  },
  MID: {
    green_buffer_pct: 0.25, // green if projectedRoas >= breakEvenRoas * 1.25
    red_buffer_pct: 0.15,
    source: 6,
    confidence: "high",
    reasoning: "TGM 2026 [^6] '+25% buffer' rule. MID margin (25-50%) needs 2-4x break-even ROAS — a 25% buffer is the cited minimum for healthy.",
  },
  LOW: {
    green_buffer_pct: 0.50, // green if projectedRoas >= breakEvenRoas * 1.50
    red_buffer_pct: 0.10,   // red if projectedRoas < breakEvenRoas * 0.90 (tighter)
    source: 8,
    confidence: "moderate",
    reasoning: "Promarketer 2026 [^8] notes low-margin may need 8x ROAS (above 5x BE = +60% buffer); Foundry CRO [^5] '2x BE = healthy' would imply +100%. We use +50% as conservative midpoint. Red threshold tightens to -10% because LOW margin has less recovery room from a near-break-even verdict.",
  },
  notes: "Verdict applies to PROJECTED ROAS at industry-prior performance. Brand-specific historical ROAS (L1/L2 in v5 waterfall) overrides. Buffer is a margin against industry-prior uncertainty, not against actual performance. If LOW-margin brands hit too many 'green' verdicts in production, dial green_buffer_pct up to 0.75.",
};

// ---------------------------------------------------------------------------
// DECISION SITE 4 — Kill threshold CPA drift by margin.
//
// Universal kill rules (HIGH confidence, applied across all tiers):
//   - Hard kill: 3x target CPA spent with zero purchases [^9][^15]
//   - Day 10+ kill: 50% above target, no downward trend [^9]
//   - Hold zone: 10-30% above target [^9]
//
// Per-tier adjustments are MODERATE confidence — internally derived from
// break-even-CPA cushion math. LOW margin = tighter drift before kill.
// ---------------------------------------------------------------------------
export const KILL_THRESHOLD_DRIFT_BY_MARGIN = {
  HIGH: {
    hard_kill_zero_purchases_multiple_of_target_cpa: 3.0,
    cpa_drift_kill_pct_above_target: 60, // pause if observed CPA > target * 1.60
    cpa_drift_hold_zone_pct: [10, 60],   // hold + monitor for 3 days
    min_evaluation_days: 10,
    source: 9,
    confidence: "moderate",
    reasoning: "Coinis 2026 [^9] baseline 50% drift kill. HIGH-margin gets a 10pp wider tolerance (60%) because BE-CPA cushion is large — e.g. 70% margin x $50 AOV = $35 BE-CPA, a 60% drift over a $17.50 target ($28 observed) still leaves $7 margin per conversion.",
  },
  MID: {
    hard_kill_zero_purchases_multiple_of_target_cpa: 3.0,
    cpa_drift_kill_pct_above_target: 50,
    cpa_drift_hold_zone_pct: [10, 50],
    min_evaluation_days: 10,
    source: 9,
    confidence: "high",
    reasoning: "Coinis 2026 [^9] direct quote: '50%+ above target by day 10 = pause ad set'. This is the published baseline.",
  },
  LOW: {
    hard_kill_zero_purchases_multiple_of_target_cpa: 2.5,
    cpa_drift_kill_pct_above_target: 40,
    cpa_drift_hold_zone_pct: [10, 40],
    min_evaluation_days: 10,
    source: null,
    confidence: "low",
    reasoning: "Internally derived. LOW margin BE-CPA is tight (e.g. 20% margin x $50 AOV = $10 BE-CPA); 40% drift over a $5 target ($7 observed) is already at 70% of BE — every additional dollar of drift is loss territory. Hard kill tightens to 2.5x because zero-conversion spend on thin margin is closer to absolute loss territory.",
  },
  notes: "Triple Whale [^15] additional rules apply universally: 'Sinking Ship' (3x AOV spent, zero ROAS) and 'Leaky Bucket' (3x AOV spent, ROAS below account average). These are hard auto-kills regardless of tier. Kill rules don't currently distinguish drift from attribution lag — late-attribution events may inflate observed CPA on day 10. In 2026, attribution windows are tightening so this concern is more salient (see [^17] in research markdown).",
};

// ---------------------------------------------------------------------------
// LOOKUP HELPERS
// ---------------------------------------------------------------------------

const TIER_KEYS = Object.freeze(["HIGH", "MID", "LOW"]);

/**
 * Internal helper — coerce a margin_tier value to a canonical key. Accepts
 * "HIGH"/"MID"/"LOW" or numeric margin_percent. Returns null for invalid.
 *
 * @param {string|number|null|undefined} marginTierOrPct
 * @returns {"HIGH"|"MID"|"LOW"|null}
 */
function normalizeTier(marginTierOrPct) {
  if (marginTierOrPct == null) return null;
  if (typeof marginTierOrPct === "string") {
    const upper = marginTierOrPct.toUpperCase();
    return TIER_KEYS.includes(upper) ? upper : null;
  }
  if (typeof marginTierOrPct === "number" && Number.isFinite(marginTierOrPct)) {
    if (marginTierOrPct < 0) return null;
    if (marginTierOrPct >= MARGIN_TIER_THRESHOLDS.HIGH_FLOOR_PCT) return "HIGH";
    if (marginTierOrPct >= MARGIN_TIER_THRESHOLDS.MID_FLOOR_PCT) return "MID";
    return "LOW";
  }
  return null;
}

/**
 * Site 1 — recommend optimization event given margin tier, daily budget, and
 * target CPA. Steps down the ladder (Purchase -> ATC -> ViewContent ->
 * LinkClick) if projected weekly events at the tier's required threshold
 * cannot be reached.
 *
 * @param {Object} params
 * @param {string|number} params.marginTier - "HIGH"/"MID"/"LOW" or margin_percent
 * @param {number} params.dailyBudgetCents
 * @param {number} params.targetCpaCents
 * @returns {{ event: string, requiredWeeklyEvents: number, projectedWeeklyPurchases: number, source: number, confidence: string, reasoning: string } | null}
 */
export function recommendOptimizationEvent({ marginTier, dailyBudgetCents, targetCpaCents }) {
  const tier = normalizeTier(marginTier);
  if (!tier) return null;
  if (!Number.isFinite(dailyBudgetCents) || dailyBudgetCents <= 0) return null;
  if (!Number.isFinite(targetCpaCents) || targetCpaCents <= 0) return null;

  const tierEntry = OPTIMIZATION_EVENT_DECISION_TABLE.required_events_multiplier_by_tier[tier];
  const required = tierEntry.weekly_required;

  const projectedWeeklyPurchases = (dailyBudgetCents * 7) / targetCpaCents;
  const ladder = OPTIMIZATION_EVENT_DECISION_TABLE.ladder;

  let event;
  let reasoning;
  if (projectedWeeklyPurchases >= required) {
    event = "PURCHASE";
    reasoning = `${projectedWeeklyPurchases.toFixed(1)} projected weekly Purchases >= ${required} required (${tier} tier).`;
  } else if (projectedWeeklyPurchases * ladder.ATC_TO_PURCHASE >= required) {
    event = "ADD_TO_CART";
    reasoning = `Projected Purchases too low for ${tier}; ATC at ~${ladder.ATC_TO_PURCHASE}x = ${(projectedWeeklyPurchases * ladder.ATC_TO_PURCHASE).toFixed(1)} >= ${required}.`;
  } else if (projectedWeeklyPurchases * ladder.VIEW_CONTENT_TO_PURCHASE >= required) {
    event = "VIEW_CONTENT";
    reasoning = `ATC also insufficient; ViewContent at ~${ladder.VIEW_CONTENT_TO_PURCHASE}x = ${(projectedWeeklyPurchases * ladder.VIEW_CONTENT_TO_PURCHASE).toFixed(1)} >= ${required}.`;
  } else {
    event = "LINK_CLICK";
    reasoning = `Budget too small for any conversion event at ${tier} required floor (${required}). Falling back to LINK_CLICK.`;
  }

  return {
    event,
    requiredWeeklyEvents: required,
    projectedWeeklyPurchases: +projectedWeeklyPurchases.toFixed(2),
    source: tierEntry.source ?? 1,
    confidence: tierEntry.confidence,
    reasoning,
  };
}

/**
 * Site 2 — return the per-tier event-count floors. Caller uses these to gate
 * winner-declaration and kill decisions.
 *
 * @param {string|number} marginTier
 * @returns {{ weekly_events_required: number, min_events_before_winner_declared: number, min_events_before_kill_decision: number, source: number|null, confidence: string, reasoning: string } | null}
 */
export function learningFloorEvents(marginTier) {
  const tier = normalizeTier(marginTier);
  if (!tier) return null;
  return LEARNING_FLOOR_BY_MARGIN[tier];
}

/**
 * Site 3 — return the verdict cutoffs for the profitability check.
 *
 * @param {string|number} marginTier
 * @returns {{ green_buffer_pct: number, red_buffer_pct: number, source: number, confidence: string, reasoning: string } | null}
 */
export function verdictCutoffs(marginTier) {
  const tier = normalizeTier(marginTier);
  if (!tier) return null;
  return PROFITABILITY_VERDICT_THRESHOLDS_BY_MARGIN[tier];
}

/**
 * Site 3 helper — given projected ROAS and break-even ROAS, classify the
 * verdict using the per-tier buffers. Drop-in replacement for the flat
 * VERDICT_BUFFER logic in profitabilityCheck.js.
 *
 * @param {Object} params
 * @param {string|number} params.marginTier
 * @param {number} params.projectedRoas
 * @param {number} params.breakEvenRoas
 * @returns {{ verdict: "green"|"amber"|"red", greenThreshold: number, redThreshold: number, source: number, confidence: string } | null}
 */
export function classifyVerdict({ marginTier, projectedRoas, breakEvenRoas }) {
  const cutoffs = verdictCutoffs(marginTier);
  if (!cutoffs) return null;
  if (!Number.isFinite(projectedRoas) || !Number.isFinite(breakEvenRoas) || breakEvenRoas <= 0) return null;

  const greenThreshold = breakEvenRoas * (1 + cutoffs.green_buffer_pct);
  const redThreshold = breakEvenRoas * (1 - cutoffs.red_buffer_pct);

  let verdict;
  if (projectedRoas >= greenThreshold) verdict = "green";
  else if (projectedRoas < redThreshold) verdict = "red";
  else verdict = "amber";

  return {
    verdict,
    greenThreshold: +greenThreshold.toFixed(3),
    redThreshold: +redThreshold.toFixed(3),
    source: cutoffs.source,
    confidence: cutoffs.confidence,
  };
}

/**
 * Site 4 — return the kill threshold drift parameters.
 *
 * @param {string|number} marginTier
 * @returns {{ hard_kill_zero_purchases_multiple_of_target_cpa: number, cpa_drift_kill_pct_above_target: number, cpa_drift_hold_zone_pct: number[], min_evaluation_days: number, source: number|null, confidence: string, reasoning: string } | null}
 */
export function killThresholdDriftPct(marginTier) {
  const tier = normalizeTier(marginTier);
  if (!tier) return null;
  return KILL_THRESHOLD_DRIFT_BY_MARGIN[tier];
}

/**
 * Site 4 helper — given observed CPA, target CPA, observed days running, and
 * total spend with zero purchases (if any), return a kill recommendation.
 *
 * @param {Object} params
 * @param {string|number} params.marginTier
 * @param {number} params.observedCpaCents
 * @param {number} params.targetCpaCents
 * @param {number} params.daysRunning
 * @param {number} [params.spendWithZeroPurchasesCents]  - cumulative spend so far if zero conversions
 * @returns {{ action: "kill"|"hold"|"healthy"|"insufficient_data", reason: string, source: number|null, confidence: string } | null}
 */
export function recommendKillAction({
  marginTier,
  observedCpaCents,
  targetCpaCents,
  daysRunning,
  spendWithZeroPurchasesCents,
}) {
  const tier = normalizeTier(marginTier);
  if (!tier) return null;
  if (!Number.isFinite(targetCpaCents) || targetCpaCents <= 0) return null;
  const params = KILL_THRESHOLD_DRIFT_BY_MARGIN[tier];

  // Hard-kill rule: zero conversions but spend exceeds Nx target CPA
  if (Number.isFinite(spendWithZeroPurchasesCents) && spendWithZeroPurchasesCents > 0) {
    const hardKillCents = targetCpaCents * params.hard_kill_zero_purchases_multiple_of_target_cpa;
    if (spendWithZeroPurchasesCents >= hardKillCents) {
      return {
        action: "kill",
        reason: `Spent ${(spendWithZeroPurchasesCents / 100).toFixed(2)} >= ${params.hard_kill_zero_purchases_multiple_of_target_cpa}x target CPA with zero purchases (${tier} tier).`,
        source: 9,
        confidence: "high",
      };
    }
  }

  // CPA drift rules require days_running >= min_evaluation_days
  if (!Number.isFinite(observedCpaCents) || observedCpaCents <= 0) {
    return { action: "insufficient_data", reason: "No observed CPA yet.", source: null, confidence: "high" };
  }
  if (!Number.isFinite(daysRunning) || daysRunning < params.min_evaluation_days) {
    return {
      action: "insufficient_data",
      reason: `Only ${daysRunning} days observed; need >= ${params.min_evaluation_days} for ${tier} tier kill decision.`,
      source: 9,
      confidence: "high",
    };
  }

  const driftPct = ((observedCpaCents - targetCpaCents) / targetCpaCents) * 100;
  if (driftPct >= params.cpa_drift_kill_pct_above_target) {
    return {
      action: "kill",
      reason: `Observed CPA ${(observedCpaCents / 100).toFixed(2)} is ${driftPct.toFixed(1)}% above target — exceeds ${tier} kill threshold (${params.cpa_drift_kill_pct_above_target}%).`,
      source: params.source,
      confidence: params.confidence,
    };
  }
  if (driftPct >= params.cpa_drift_hold_zone_pct[0]) {
    return {
      action: "hold",
      reason: `Drift ${driftPct.toFixed(1)}% in hold zone (${params.cpa_drift_hold_zone_pct[0]}-${params.cpa_drift_hold_zone_pct[1]}%) for ${tier} tier — monitor 3 more days for trend.`,
      source: params.source,
      confidence: params.confidence,
    };
  }
  return {
    action: "healthy",
    reason: `Observed CPA within ${params.cpa_drift_hold_zone_pct[0]}% of target.`,
    source: params.source,
    confidence: params.confidence,
  };
}
