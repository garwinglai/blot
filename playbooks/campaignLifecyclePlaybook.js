/**
 * Campaign lifecycle playbook — the decision engine.
 * Detects which stage a campaign is in and returns stage-specific rules.
 * Uses signals from fetchFreshCampaignData. No new API calls.
 *
 * Waterfall evaluates ALL signals every pass. Primary stage sets main advice,
 * alerts surface secondary concerns the AI should mention.
 *
 * Sources:
 * - Meta Help Center (2628521100959440): Learning phase mechanics, reset conditions
 * - Meta Budget Change Guidelines: >20% change triggers learning reset [Meta documented]
 * - Jon Loomer, Andrew Hubbard: 7-day dormancy threshold [practitioner consensus]
 * - Benly.ai, Search Engine Land, Sagum: Frequency fatigue thresholds [industry consensus]
 * - Marpipe, Admetrics: Scaling cadence and cooldown [practitioner consensus]
 */

import { FATIGUE_THRESHOLDS } from "./creativeFatiguePlaybook";
import { SCALING_RULES } from "./scalingPlaybook";

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-17",
  nextReviewDue: "2026-07-17",
  sources: [
    { name: "Meta Help Center — Learning Phase", url: "https://www.facebook.com/business/help/2628521100959440", accessed: "2026-04-17" },
    { name: "Meta — Budget Change Impact", url: "https://www.facebook.com/business/help/214319341922580", accessed: "2026-04-17" },
    { name: "Jon Loomer — Dormancy Reset", url: "https://www.jonloomer.com/learning-phase/", accessed: "2026-04-17" },
    { name: "Benly.ai — Frequency Fatigue", url: "https://benly.ai/blog/ad-frequency", accessed: "2026-03-27" },
    { name: "Marpipe — Scaling", url: "https://marpipe.com/blog/scaling-meta-ads", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["LIFECYCLE_THRESHOLDS"],
};

/**
 * All thresholds in one place. Tagged with research quality.
 * Referenced by cron pipeline, diagnosis engine, and chat injection.
 */
export const LIFECYCLE_THRESHOLDS = {
  // Frequency fatigue — imported from creativeFatiguePlaybook for single source of truth
  frequencyFatigueCold: FATIGUE_THRESHOLDS.FREQ_PROSPECTING,   // 3.0 [industry consensus]
  frequencyFatigueWarm: FATIGUE_THRESHOLDS.FREQ_RETARGETING,   // 5.0 [industry consensus]

  // Learning phase
  learningPhaseEvents: 50,           // ~50 optimization events to exit [Meta documented]
  learningPhaseDays: 7,              // 7-day window for 50 events [Meta documented]
  learningResetBudgetPct: 20,        // >20% budget change triggers reset [Meta documented]

  // Dormancy
  dormancyResetDays: 7,              // 7+ days no spend = learning likely reset [practitioner consensus, NOT Meta exact]
  dormancyMinAgeDays: 14,            // Don't flag young campaigns as dormant [configurable default]
  dormancyActivityPct: 30,           // <30% activity ratio = effectively dormant [configurable default]

  // Scaling — imported from scalingPlaybook for single source of truth
  maxBudgetIncreasePct: SCALING_RULES.MAX_INCREASE_PCT,       // 20% [Meta documented]
  budgetCooldownDays: SCALING_RULES.INTERVAL_DAYS,            // 3 days [practitioner consensus]
  scaleCpaRisePausePct: SCALING_RULES.CPA_RISE_PAUSE_PCT,     // 15% [practitioner consensus]

  // Scale gate
  scaleMinRoasMultiplier: 1.5,       // ROAS >= 1.5x break-even to scale [configurable default — need buffer]
  scaleMinConsecutiveDays: 3,        // 3+ consecutive days above threshold [practitioner consensus]

  // Pause / kill
  killThresholdMultiplier: 2.0,      // CPA > 2x target = kill [configurable default]
  killMinImpressions: 1000,          // Minimum data before kill decision [configurable default]
  pauseCpaMultiplier: 1.5,           // CPA > 1.5x target for extended period = pause [configurable default]
  pauseMinDays: 5,                   // Days above threshold before pausing [configurable default]

  // Minimum data for any decision
  minImpressionsPerAd: 500,          // [practitioner consensus]
  minConversionsForDecision: 50,     // [Meta documented — matches learning phase]

  // CPA variance bands
  cpaVarianceHealthyPct: 10,         // <10% from target = healthy [configurable default]
  cpaVarianceWatchPct: 30,           // 10-30% = watch, >30% = action [configurable default]
};

// ── Stage rules ────────────────────────────────────────────────────

const STAGE_RULES = {
  dormant: {
    actions: [
      "Create a new campaign instead of resuming — Meta often favors new campaign IDs",
      "Budget first 5-7 days as learning cost if re-testing",
      "Use at least $20/day and 3+ creatives for a proper restart",
      "Consider duplicating the campaign structure with fresh creative",
    ],
    avoid: [
      "Do NOT suggest 'just unpause it' — the algorithm has no recent learning data",
      "Do NOT expect pre-pause performance levels immediately",
      "Do NOT resume without reviewing whether the original creative is still relevant",
    ],
    thresholds: {
      dormancyDays: LIFECYCLE_THRESHOLDS.dormancyResetDays,
      activityPct: LIFECYCLE_THRESHOLDS.dormancyActivityPct,
    },
  },
  learning: {
    actions: [
      "Wait — Meta needs ~50 optimization events (or ~7 days) to exit learning",
      "Monitor daily but do NOT intervene unless there are delivery issues",
      "Set expectations: CPAs will be higher and volatile during learning",
    ],
    avoid: [
      "Do NOT change budget (>20% triggers learning reset)",
      "Do NOT edit audience or targeting",
      "Do NOT pause or restart ads",
      "Do NOT judge performance until learning exits",
    ],
    thresholds: {
      events: LIFECYCLE_THRESHOLDS.learningPhaseEvents,
      days: LIFECYCLE_THRESHOLDS.learningPhaseDays,
      budgetChangePct: LIFECYCLE_THRESHOLDS.learningResetBudgetPct,
    },
  },
  declining: {
    actions: [
      "Diagnose root cause FIRST — is it creative fatigue, audience saturation, or seasonal?",
      "If frequency rising + CTR dropping: creative fatigue — refresh creative",
      "If reach shrinking: audience saturation — expand or refresh audience",
      "If CPM rising across the board: seasonal/competitive pressure — may need to ride it out",
    ],
    avoid: [
      "Do NOT increase budget on a declining campaign — it accelerates the decline",
      "Do NOT make multiple changes at once — isolate variables",
      "Do NOT panic-pause after one bad day — look for 3+ day trends",
    ],
    thresholds: {
      frequencyCold: LIFECYCLE_THRESHOLDS.frequencyFatigueCold,
      frequencyWarm: LIFECYCLE_THRESHOLDS.frequencyFatigueWarm,
    },
  },
  scaling: {
    actions: [
      `Increase budget max ${LIFECYCLE_THRESHOLDS.maxBudgetIncreasePct}% every ${LIFECYCLE_THRESHOLDS.budgetCooldownDays} days`,
      "Monitor CPA for 48h after each increase",
      `If CPA rises >${LIFECYCLE_THRESHOLDS.scaleCpaRisePausePct}% from pre-scale baseline, revert and wait ${LIFECYCLE_THRESHOLDS.budgetCooldownDays} days`,
      "Watch for audience size cap — frequency rising with budget = audience too small",
    ],
    avoid: [
      `Do NOT increase budget more than ${LIFECYCLE_THRESHOLDS.maxBudgetIncreasePct}% at once — triggers learning reset`,
      "Do NOT scale during the first 24h after a previous scale (budget acceleration burn-in)",
      "Do NOT scale during known high-CPM periods without flagging the risk",
    ],
    thresholds: {
      maxIncreasePct: LIFECYCLE_THRESHOLDS.maxBudgetIncreasePct,
      cooldownDays: LIFECYCLE_THRESHOLDS.budgetCooldownDays,
      cpaRisePausePct: LIFECYCLE_THRESHOLDS.scaleCpaRisePausePct,
      minRoasMultiplier: LIFECYCLE_THRESHOLDS.scaleMinRoasMultiplier,
    },
  },
  optimizing: {
    actions: [
      "Test incrementally — one variable at a time",
      "Compare ad sets by CPA and ROAS to identify winners",
      "Wait for statistical significance before declaring winners (500+ impressions, 20+ conversions per variant)",
      "Graduate winners to higher budget, pause losers",
    ],
    avoid: [
      "Do NOT make multiple changes simultaneously",
      "Do NOT declare a winner before minimum data thresholds",
    ],
    thresholds: {
      minImpressions: LIFECYCLE_THRESHOLDS.minImpressionsPerAd,
      minConversions: LIFECYCLE_THRESHOLDS.minConversionsForDecision,
    },
  },
};

/**
 * Get the rules for a lifecycle stage.
 * @param {string} stage
 * @returns {{ actions: string[], avoid: string[], thresholds: object }}
 */
export function getStageRules(stage) {
  return STAGE_RULES[stage] || STAGE_RULES.optimizing;
}

// ── Lifecycle detection ────────────────────────────────────────────

/**
 * Detect the campaign lifecycle stage from fresh Meta data.
 * Evaluates ALL signals every pass. Primary stage sets main advice,
 * alerts surface secondary concerns.
 *
 * @param {object} freshData - Return value of fetchFreshCampaignData()
 * @param {object} [planData] - Optional plan_data for break-even context
 * @returns {{ primaryStage: string, primaryEvidence: string, allSignals: object, alerts: string[] }}
 */
export function detectLifecycleStage(freshData, planData = null) {
  if (!freshData) {
    return {
      primaryStage: "optimizing",
      primaryEvidence: "No live data available — defaulting to optimizing",
      allSignals: {},
      alerts: [],
    };
  }

  const signals = {
    dormancy: evaluateDormancy(freshData),
    learning: evaluateLearning(freshData),
    declining: evaluateDeclining(freshData),
    scaling: evaluateScaling(freshData, planData),
    optimizing: { triggered: false },
  };

  // Build alerts from non-primary triggered signals
  const alerts = [];
  let primaryStage = "optimizing";
  let primaryEvidence = "Learning complete, metrics stable — normal optimization";

  // Waterfall: most actionable stage wins
  if (signals.dormancy.triggered) {
    primaryStage = "dormant";
    primaryEvidence = signals.dormancy.evidence;
  } else if (signals.learning.triggered) {
    primaryStage = "learning";
    primaryEvidence = signals.learning.evidence;
  } else if (signals.declining.triggered) {
    primaryStage = "declining";
    primaryEvidence = signals.declining.evidence;
  } else if (signals.scaling.triggered) {
    primaryStage = "scaling";
    primaryEvidence = signals.scaling.evidence;
  } else {
    signals.optimizing.triggered = true;
  }

  // Surface secondary concerns as alerts.
  // Alerts can come from triggered signals (secondary stage concerns)
  // OR from non-triggered signals with contextual notes (e.g., low activity
  // ratio on a currently active campaign — not dormant, but worth noting).
  for (const [key, signal] of Object.entries(signals)) {
    if (key !== primaryStage && signal.alert) {
      alerts.push(signal.alert);
    }
  }

  return { primaryStage, primaryEvidence, allSignals: signals, alerts };
}

// ── Signal evaluators ──────────────────────────────────────────────

function evaluateDormancy(data) {
  const dt = data.dailyTrend;
  const cd = data.campaignDetail;
  const result = { triggered: false, daysDormant: 0, activityRatio: null, evidence: "", alert: "" };

  const daysDormant = dt?.daysDormant ?? 0;
  const activityPct = cd?.activityRatio?.pct ?? null;
  const campaignAgeDays = cd?.activityRatio?.campaignAgeDays ?? 0;

  // Direct dormancy: 7+ days since last spend
  if (daysDormant >= LIFECYCLE_THRESHOLDS.dormancyResetDays) {
    result.triggered = true;
    result.daysDormant = daysDormant;
    result.evidence = `${daysDormant} days since last spend. Learning phase is likely reset (industry threshold: ${LIFECYCLE_THRESHOLDS.dormancyResetDays} days).`;
    result.alert = `Campaign dormant ${daysDormant} days — learning phase is reset. Do not resume without a restart plan.`;
    return result;
  }

  // Activity ratio dormancy: <30% activity on mature campaigns (14+ days old)
  // ONLY triggers if the campaign is also currently not spending (daysDormant >= 7).
  // If it IS currently spending, the activity ratio is historical context, not a
  // dormancy signal. Example: campaign ran 2 days, paused 2 months, restarted 9 days
  // ago → 16% activity but currently active and re-learning. Not dormant.
  if (activityPct != null && activityPct < LIFECYCLE_THRESHOLDS.dormancyActivityPct
      && campaignAgeDays >= LIFECYCLE_THRESHOLDS.dormancyMinAgeDays
      && daysDormant >= LIFECYCLE_THRESHOLDS.dormancyResetDays) {
    const activeDays = cd.activityRatio.estimatedDaysActive;
    result.triggered = true;
    result.activityRatio = activityPct;
    result.evidence = `${activityPct}% activity ratio (${activeDays} active days out of ${campaignAgeDays}). Effectively dormant — campaign was mostly inactive and not currently spending.`;
    result.alert = `Campaign mostly inactive (${activityPct}% activity) and not spending — treat as dormant despite status.`;
    return result;
  }

  // Low activity ratio but currently active — context note, not dormancy trigger.
  // The waterfall continues to evaluate learning/declining/scaling/optimizing
  // based on current signals. The AI gets the historical context to reason about.
  if (activityPct != null && activityPct < LIFECYCLE_THRESHOLDS.dormancyActivityPct
      && campaignAgeDays >= LIFECYCLE_THRESHOLDS.dormancyMinAgeDays
      && daysDormant < LIFECYCLE_THRESHOLDS.dormancyResetDays) {
    const activeDays = cd.activityRatio.estimatedDaysActive;
    result.activityRatio = activityPct;
    result.alert = `Low historical activity (${activityPct}% — ${activeDays} of ${campaignAgeDays} days active). Campaign is currently running but was mostly paused before. Previous learning data is stale — evaluate current run independently.`;
  }

  result.daysDormant = daysDormant;
  result.activityRatio = activityPct;
  return result;
}

function evaluateLearning(data) {
  const adSets = data.adSetSummaries || [];
  const result = { triggered: false, adSetsLearning: 0, adSetsLimited: 0, adSetsTotal: adSets.length, evidence: "", alert: "" };

  const learning = adSets.filter(as => as.isLearning || as.learningStatus === "LEARNING");
  const limited = adSets.filter(as => as.learningStatus === "LEARNING_LIMITED");

  result.adSetsLearning = learning.length;
  result.adSetsLimited = limited.length;

  if (learning.length > 0) {
    result.triggered = true;
    result.evidence = `${learning.length} of ${adSets.length} ad sets in LEARNING status. Do not make changes until learning exits (~50 events or ~7 days).`;
    result.alert = `${learning.length} ad set(s) still in learning phase — no changes until it exits.`;
  } else if (limited.length > 0) {
    result.triggered = true;
    result.evidence = `${limited.length} of ${adSets.length} ad sets in LEARNING_LIMITED. Not enough optimization events to fully exit learning. Consider increasing budget or broadening audience.`;
    result.alert = `${limited.length} ad set(s) in Learning Limited — may need budget or audience adjustment.`;
  }

  return result;
}

function evaluateDeclining(data) {
  const dt = data.dailyTrend;
  const result = { triggered: false, frequency: 0, frequencyTrend: "stable", roasTrend: null, evidence: "", alert: "" };

  if (!dt) return result;

  const freqRecent = dt.frequencyRecent || 0;
  const freqPrior = dt.frequencyPrior || 0;
  const freqRising = freqRecent > freqPrior && freqRecent > 0;
  const freqAboveThreshold = freqRecent >= LIFECYCLE_THRESHOLDS.frequencyFatigueCold;

  result.frequency = freqRecent;
  result.frequencyTrend = freqRising ? "rising" : "stable";

  // ROAS declining (if available from enhanced dailyTrend)
  const roasTrend = dt.roasTrend ?? null;
  result.roasTrend = roasTrend;
  const roasDeclining = roasTrend != null && roasTrend < -10; // >10% decline

  // Frequency fatigue: above threshold AND rising
  if (freqAboveThreshold && freqRising) {
    result.triggered = true;
    result.evidence = `Frequency ${freqRecent.toFixed(1)} (above ${LIFECYCLE_THRESHOLDS.frequencyFatigueCold} threshold) and rising from ${freqPrior.toFixed(1)}. Creative fatigue likely.`;
    result.alert = `Frequency ${freqRecent.toFixed(1)} and rising — creative fatigue signal. Consider refreshing creative.`;
    return result;
  }

  // ROAS declining significantly
  if (roasDeclining) {
    result.triggered = true;
    result.evidence = `ROAS declining ${Math.abs(roasTrend)}% (recent 3-day avg vs prior 4-day avg). Performance degrading.`;
    result.alert = `ROAS declining ${Math.abs(roasTrend)}% — diagnose root cause before taking action.`;
    return result;
  }

  // Spend trend negative with no improvement
  if (dt.spendTrendPct != null && dt.spendTrendPct < -20) {
    result.triggered = true;
    result.evidence = `Spend trend ${dt.spendTrendPct}% — Meta is spending less, likely due to declining performance.`;
    result.alert = `Spend declining ${Math.abs(dt.spendTrendPct)}% — Meta reducing delivery, possibly due to poor performance signals.`;
    return result;
  }

  // Non-triggered but notable frequency
  if (freqRecent >= LIFECYCLE_THRESHOLDS.frequencyFatigueCold * 0.85) {
    result.alert = `Frequency ${freqRecent.toFixed(1)} approaching fatigue threshold (${LIFECYCLE_THRESHOLDS.frequencyFatigueCold}). Monitor closely.`;
  }

  return result;
}

function evaluateScaling(data, planData) {
  const dt = data.dailyTrend;
  const result = { triggered: false, evidence: "", alert: "" };

  if (!dt || dt.spendTrendPct == null) return result;

  // Spend increasing significantly suggests recent scaling
  if (dt.spendTrendPct > 10) {
    const roas = data.last7Days?.roas || data.lifetime?.roas;
    const breakEvenRoas = planData?.success_metrics?.target_roas
      ? (1 / planData.success_metrics.target_roas)
      : null;

    if (roas && roas > 0) {
      result.triggered = true;
      const roasStr = roas.toFixed(2);
      result.evidence = `Spend trend +${dt.spendTrendPct}% (recent scaling detected). ROAS ${roasStr}x.`;
      if (breakEvenRoas && roas < breakEvenRoas * LIFECYCLE_THRESHOLDS.scaleMinRoasMultiplier) {
        result.alert = `Budget was recently increased but ROAS (${roasStr}x) is below the ${LIFECYCLE_THRESHOLDS.scaleMinRoasMultiplier}x break-even buffer. Monitor CPA closely.`;
      }
    }
  }

  return result;
}

// ── Budget type recommendation ─────────────────────────────────────

/**
 * Recommend budget type (daily vs lifetime) based on campaign context.
 * @param {{ isFirstCampaign?: boolean, isTesting?: boolean, hasEndDate?: boolean, stage?: string }} ctx
 * @returns {{ type: "daily"|"lifetime", reasoning: string }}
 */
export function recommendBudgetType(ctx = {}) {
  if (ctx.isFirstCampaign || ctx.isTesting) {
    return {
      type: "lifetime",
      reasoning: "Lifetime budget provides a hard cap while testing. You know the maximum you'll spend.",
    };
  }
  if (ctx.hasEndDate) {
    return {
      type: "lifetime",
      reasoning: "Lifetime budget with end date lets Meta optimize delivery across the campaign window.",
    };
  }
  if (ctx.stage === "scaling") {
    return {
      type: "daily",
      reasoning: "Daily budget gives flexibility for gradual 15-20% increases during scaling.",
    };
  }
  // Default for ongoing campaigns
  return {
    type: "daily",
    reasoning: "Daily budget for ongoing campaigns — predictable daily spend, easy to adjust.",
  };
}
