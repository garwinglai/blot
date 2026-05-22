/**
 * Deterministic budget+schedule strategy classifier — runs every turn after
 * computeBudgetRecommendation. Takes everything Blot knows about the user's
 * stated intent (daily, total, deadline, volume, ROAS, CPA cap, vague,
 * frontload preference) and produces the full strategist response shape:
 *
 *   - which `case` we're in (default / daily_below_floor / total_only /
 *     deadline_locked / volume_target / roas_target / cpa_cap /
 *     frontload_eligible / vague)
 *   - recommended daily, duration, total
 *   - per-plan kill / refresh / scale rules (composed from archetype defaults
 *     + projection math)
 *   - frontload eligibility (auto-default ONLY when calibrated≥med, decision
 *     velocity stated, budget ≥ 2× learning floor, single-ad-set archetype)
 *   - 2–3 path options when the situation has multiple sensible answers
 *   - honored_user_inputs naming what the user said that we respected
 *
 * Pure function — no I/O. The card and LLM both read this so the math + the
 * chat words match.
 *
 * Why this exists: previous flow asked daily + period in one card and
 * duration + start in a second card, treating "7-day learning phase" as a
 * fixed runtime. Real strategists frame it as a max review window with kill
 * rules. They also respect what the user said (never silently override) and
 * default to steady-pace learning, not frontloading. Frontloading is a
 * scaling tool, not a testing tool.
 */

import { planLearningPhasePassthrough } from "@/lib/ads/business/planLearningPhasePassthrough";

const LEARNING_EVENTS = 50;
const LEARNING_DAYS = 7;
const FLOOR_TOO_LOW_RATIO = 0.7;     // stated daily under 70% of floor → daily_below_floor
const FRONTLOAD_BUDGET_MULTIPLIER = 2; // stated daily ≥ 2× floor unlocks frontload-eligible
const KILL_AT_DAY_DEFAULT = 3;
const REFRESH_AT_DAY_DEFAULT = 5;
const SCALE_AT_DAY_DEFAULT = 5;
const KILL_CPA_PROJECTED_MULTIPLIER = 1.5; // kill threshold = min(projected × 1.5, break_even)
const REFRESH_VOLUME_FLOOR_PCT = 0.4;      // 40% of 50-event target by day 5 → ~20 events
const SCALE_CPA_BELOW_PCT = 0.7;           // 30% under projected → scale signal

/**
 * @typedef {"default"|"daily_below_floor"|"weekly_period"|"monthly_period"|"total_only"|"deadline_locked"|"volume_target"|"roas_target"|"cpa_cap"|"frontload_eligible"|"vague"} BudgetCase
 *
 * @typedef {Object} BudgetStrategyOption
 * @property {string} label              — UI chip label, e.g. "Steady — recommended"
 * @property {number} daily_cents
 * @property {number} duration_days
 * @property {number} total_cents
 * @property {string} why                — one-line plain-language reason
 *
 * @typedef {Object} BudgetStrategyWarning
 * @property {"info"|"warn"|"critical"} severity
 * @property {string} message
 * @property {string|null} citation
 *
 * @typedef {Object} BudgetStrategy
 * @property {BudgetCase} case
 * @property {number} recommended_daily_cents
 * @property {number} recommended_duration_days
 * @property {number} recommended_total_cents
 * @property {number|null} total_cash_cents — period-agnostic cash window
 *   (monthly cycle, weekly cycle, lifetime total, or stated daily × duration)
 *   used to compute learning_passthrough. Null when no stated intent.
 * @property {Object|null} learning_passthrough — output of
 *   planLearningPhasePassthrough: { learning_floor_daily_cents, runway_days_at_floor,
 *   clears_learning_phase, events_projected_in_7_days, ... }. Null when projectedCpaCents
 *   is missing. PRIMARY anchor for budget framing.
 * @property {number|null} kill_cpa_cents
 * @property {number} kill_at_day
 * @property {number} refresh_at_day
 * @property {number} refresh_if_conversions_below
 * @property {number} scale_at_day
 * @property {number|null} scale_if_cpa_below_cents
 * @property {{ eligible: boolean, daily_cents: number|null, duration_days: number|null, reason: string }} frontload_option
 * @property {BudgetStrategyOption[]} options
 * @property {BudgetStrategyWarning[]} warnings
 * @property {string[]} honored_user_inputs
 * @property {string|null} stated_shape
 */

/**
 * Compose per-plan kill / refresh / scale rules from projection + break-even.
 * Archetype kill_rules give the structural defaults (ad-level, ad-set-level,
 * refresh cadence) but the per-plan THRESHOLDS depend on the projected CPA
 * for THIS plan. We derive both:
 *   - kill threshold = min(projected × 1.5, break_even)  → don't burn past
 *     either: clearly overshooting projection OR going unprofitable
 *   - refresh volume floor = 40% of 50-event target by day 5 ≈ 20 events
 *   - scale signal = 30% under projection on day 5 (clear winner emerging)
 */
function composeRiskRules({ projectedCpaCents, breakEvenCpaCents }) {
  const killCpaCents = projectedCpaCents
    ? Math.min(Math.round(projectedCpaCents * KILL_CPA_PROJECTED_MULTIPLIER), breakEvenCpaCents)
    : breakEvenCpaCents;
  const scaleCpaBelowCents = projectedCpaCents
    ? Math.round(projectedCpaCents * SCALE_CPA_BELOW_PCT)
    : null;
  const refreshIfConversionsBelow = Math.round(LEARNING_EVENTS * REFRESH_VOLUME_FLOOR_PCT);
  return {
    kill_cpa_cents: killCpaCents,
    kill_at_day: KILL_AT_DAY_DEFAULT,
    refresh_at_day: REFRESH_AT_DAY_DEFAULT,
    refresh_if_conversions_below: refreshIfConversionsBelow,
    scale_at_day: SCALE_AT_DAY_DEFAULT,
    scale_if_cpa_below_cents: scaleCpaBelowCents,
  };
}

/**
 * Frontload eligibility — strict gate. Auto-promote to default ONLY when ALL
 * are true. In every other case, frontload is surfaced as an optional chip.
 *
 *   - calibrated_confidence ≥ med (real Meta history calibrates the projection;
 *     concentrated-risk play needs better-than-prior accuracy)
 *   - decision-velocity intent stated (need-to-test-fast, deadline ≤ 5 days)
 *   - stated/recommended daily ≥ 2× learning floor (room to compress)
 *   - single ad set across the entire plan — multi-set plans can't honestly
 *     frontload because the additional ad sets need their own learning.
 */
function evaluateFrontload({ singleAdSet, calibratedConfidence, dailyCents, learningFloorCents, decisionVelocity }) {
  const reasons = [];
  const calibratedOk = calibratedConfidence === "med" || calibratedConfidence === "high";
  if (!calibratedOk) reasons.push("calibrated_confidence_below_med");
  if (!decisionVelocity) reasons.push("no_decision_velocity_stated");
  const budgetOk = dailyCents != null && learningFloorCents > 0 && dailyCents >= learningFloorCents * FRONTLOAD_BUDGET_MULTIPLIER;
  if (!budgetOk) reasons.push("budget_below_2x_floor");
  if (!singleAdSet) reasons.push("multi_ad_set_plan");

  const eligible = reasons.length === 0;
  if (!eligible) {
    return {
      eligible: false,
      daily_cents: null,
      duration_days: null,
      reason: `Steady-pace recommended (${reasons.join(", ")}).`,
    };
  }
  // Frontload shape: ~3 days at the higher daily, then taper. We surface the
  // compressed window only — taper is post-launch monitoring's job.
  const frontloadDailyCents = Math.round(dailyCents * 1.5);
  return {
    eligible: true,
    daily_cents: frontloadDailyCents,
    duration_days: 3,
    reason: "Calibrated history + budget room + single ad set plan + decision velocity — frontload is a viable faster-decision lane.",
  };
}

/**
 * Count total ad sets across every campaign in the proposed plan. Used by
 * frontload eligibility to decide whether the plan can compress its learning
 * window. Returns 0 when the LLM hasn't articulated a plan yet — caller
 * treats 0 as "unknown/not single" so frontload stays gated.
 */
function planAdSetCount(proposedPlan) {
  if (!proposedPlan?.campaigns?.length) return 0;
  return proposedPlan.campaigns.reduce((acc, c) => acc + (c.ad_sets?.length || 0), 0);
}

/**
 * Detect decision-velocity intent from the locally-renamed stated object
 * (deadline within 5d, short duration, aggressive sizing). Operates on the
 * `stated` shape built inside computeBudgetStrategy — NOT the extracted
 * payload directly.
 */
function hasDecisionVelocity(stated) {
  if (!stated) return false;
  if (stated.deadline) {
    const deadline = new Date(stated.deadline);
    const now = new Date();
    const days = (deadline - now) / (1000 * 60 * 60 * 24);
    if (days >= 0 && days <= 5) return true;
  }
  if (stated.duration_days != null && stated.duration_days <= 5) return true;
  if (stated.vague_descriptor === "aggressive") return true;
  return false;
}

/**
 * Default learning duration — 7 days at the standard floor, scales up for
 * smaller-budget plans (because hitting 50 events takes longer at lower
 * daily). This is the MAX review window, not a fixed runtime; kill rules
 * fire earlier on bad signal.
 */
function recommendedDurationFromBudget({ dailyCents, projectedCpaCents }) {
  if (!dailyCents || dailyCents <= 0 || !projectedCpaCents || projectedCpaCents <= 0) {
    return LEARNING_DAYS;
  }
  const eventsPerDay = dailyCents / projectedCpaCents;
  if (eventsPerDay <= 0) return LEARNING_DAYS;
  const daysToFifty = LEARNING_EVENTS / eventsPerDay;
  // Cap at 21 days — any longer and the user's better off raising daily.
  // Floor at 7 — never recommend tighter than standard learning window.
  return Math.max(LEARNING_DAYS, Math.min(21, Math.ceil(daysToFifty)));
}

/**
 * @param {{
 *   workingDraft: Object,
 *   contextSnapshot: Object,
 *   budgetRecommendation: Object | null,
 *   extracted?: Object | null,
 * }} args
 * @returns {BudgetStrategy | null}
 */
export function computeBudgetStrategy({
  workingDraft,
  contextSnapshot,
  budgetRecommendation,
  extracted = null,
}) {
  // Single-ad-set check is derived from the LLM-articulated plan when present.
  // Before the strategist articulates (first turn after hard gaps clear), the
  // plan is null and we treat that as "not yet single" — frontload stays gated
  // until the plan exists, matching the prior archetype-not-set behavior.
  const proposedPlan = workingDraft?.blot_decisions?.proposed_plan || null;
  const singleAdSet = planAdSetCount(proposedPlan) === 1;
  if (!budgetRecommendation) return null;

  const {
    projected_cpa_cents: projectedCpaCents,
    break_even_cpa_cents: breakEvenCpaCents,
    recommended_daily_cents: floorDailyCents,
    stated_daily_cents: statedDailyCents,
  } = budgetRecommendation;

  // No-projection short-circuit: when neither calibrated past Meta history
  // nor industry benchmarks resolve, we can't size a learning-floor budget
  // honestly. Don't fabricate from target_cpa — return a degraded strategy
  // that signals to the LLM: ask the user what they're comfortable testing
  // with. We still echo any stated user intent so the strategist can
  // articulate "I'll proceed with what you said, but no projection to
  // compare against."
  if (budgetRecommendation.verdict === "no_projection" || floorDailyCents == null) {
    const budgetIntent = workingDraft?.user_inputs?.budget_intent || null;
    const honored = [];
    if (extracted?.stated_daily_cents) honored.push("stated_daily");
    if (extracted?.stated_total_cents) honored.push("stated_total");
    if (extracted?.stated_duration_days) honored.push("stated_duration");
    return {
      case: "no_projection",
      recommended_daily_cents: extracted?.stated_daily_cents ?? statedDailyCents ?? null,
      recommended_duration_days: extracted?.stated_duration_days ?? budgetIntent?.duration_days ?? null,
      recommended_total_cents: null,
      kill_cpa_cents: null,
      kill_at_day: null,
      refresh_at_day: null,
      refresh_if_conversions_below: null,
      scale_at_day: null,
      scale_if_cpa_below_cents: null,
      frontload_option: { eligible: false, daily_cents: null, duration_days: null, reason: null },
      options: [],
      warnings: [],
      honored_user_inputs: honored,
      stated_shape: "none",
    };
  }

  const calibratedConfidence = contextSnapshot?.meta?.calibrated_metrics?.confidence ?? null;
  const budgetIntent = workingDraft?.user_inputs?.budget_intent || null;

  // Pull stated signals: extracted (LLM-populated rich shape) takes priority,
  // budget_intent (already-saved card values) as fallback.
  const stated = {
    daily_cents: extracted?.stated_daily_cents ?? statedDailyCents ?? null,
    total_cents: extracted?.stated_total_cents ?? null,
    period: extracted?.stated_period ?? budgetIntent?.period ?? null,
    duration_days: extracted?.stated_duration_days ?? budgetIntent?.duration_days ?? null,
    deadline: extracted?.stated_deadline ?? null,
    volume_target: extracted?.stated_volume_target ?? null,
    roas_target: extracted?.stated_roas_target ?? null,
    cpa_cap_cents: extracted?.stated_cpa_cap_cents ?? null,
    vague_descriptor: extracted?.stated_vague_descriptor ?? null,
    conditional: extracted?.stated_conditional ?? null,
  };

  // honored_user_inputs — name every signal we actually respected (drives the
  // chat language: "I respected your $50/day cap and stretched the runtime.").
  const honored = [];
  if (stated.daily_cents) honored.push("stated_daily");
  if (stated.total_cents) honored.push("stated_total");
  if (stated.duration_days) honored.push("stated_duration");
  if (stated.deadline) honored.push("stated_deadline");
  if (stated.volume_target) honored.push("stated_volume_target");
  if (stated.roas_target) honored.push("stated_roas_target");
  if (stated.cpa_cap_cents) honored.push("stated_cpa_cap");
  if (stated.vague_descriptor) honored.push("stated_vague_descriptor");

  const decisionVelocity = hasDecisionVelocity(stated);
  const frontload = evaluateFrontload({
    singleAdSet,
    calibratedConfidence,
    dailyCents: stated.daily_cents ?? floorDailyCents,
    learningFloorCents: floorDailyCents,
    decisionVelocity,
  });

  const riskRules = composeRiskRules({ projectedCpaCents, breakEvenCpaCents });

  // ── Total-cash window ────────────────────────────────────────────────
  // The strategic question is "given this much cash and this projected CPA,
  // what daily × duration clears Meta's 50 events / 7 days?". Derive a
  // period-agnostic cash window so planLearningPhasePassthrough has the
  // primary input it needs.
  //   - monthly / weekly / lifetime+total: stated.total_cents IS the cycle cash
  //   - daily + duration: daily × duration_days
  //   - daily, no duration: daily × LEARNING_DAYS (treat as one-week sprint)
  //   - vague / nothing stated: floor × LEARNING_DAYS (sizes a default sprint)
  let totalCashCents = null;
  if (stated.total_cents != null && stated.total_cents > 0) {
    totalCashCents = stated.total_cents;
  } else if (stated.daily_cents != null && stated.daily_cents > 0) {
    totalCashCents = stated.daily_cents * (stated.duration_days || LEARNING_DAYS);
  } else if (floorDailyCents > 0) {
    totalCashCents = floorDailyCents * LEARNING_DAYS;
  }

  // Learning-phase pass-through plan — the PRIMARY anchor for budget
  // recommendations. Meta needs 50 events / 7 days per ad set to exit
  // learning; this primitive returns the daily that hits that threshold
  // and how many days the cash buys at that pace.
  const learningPassthrough = projectedCpaCents
    ? planLearningPhasePassthrough({
        totalCashCents,
        projectedCpaCents,
        adSetCount: 1, // single ad set during learning
      })
    : null;

  // ── Case classification ──────────────────────────────────────────────
  // Order matters: more-specific cases first, fall through to default.
  let kase = "default";
  let statedShape = "none";
  const options = [];
  const warnings = [];
  // For weekly_period / monthly_period: track the daily-equivalent and whether
  // it falls below the learning-phase floor. Used downstream to drive the
  // recommended trio (Blot recommends the floor when user's pace is too thin).
  let weeklyOrMonthlyDailyEquivCents = null;
  let weeklyOrMonthlyBelowFloor = false;

  if (stated.cpa_cap_cents) {
    kase = "cpa_cap";
    statedShape = "cpa_cap";
    if (stated.cpa_cap_cents < projectedCpaCents) {
      warnings.push({
        severity: "warn",
        message: `User's CPA cap ($${(stated.cpa_cap_cents / 100).toFixed(2)}) is below projected CPA ($${(projectedCpaCents / 100).toFixed(2)}). Plan may underperform.`,
        citation: budgetRecommendation.projected_source,
      });
    }
  } else if (stated.roas_target) {
    kase = "roas_target";
    statedShape = "roas";
  } else if (stated.volume_target) {
    kase = "volume_target";
    statedShape = "volume";
  } else if (stated.deadline) {
    kase = "deadline_locked";
    statedShape = "deadline";
  } else if (stated.daily_cents != null && floorDailyCents > 0 && stated.daily_cents < floorDailyCents * FLOOR_TOO_LOW_RATIO) {
    kase = "daily_below_floor";
    statedShape = "daily";
    // Two-option compose: learning sprint (PRIMARY) vs stretched-stated-daily.
    // The learning sprint is the anchor — clearing Meta's 50/7 threshold is
    // the goal, the user's stated daily is the constraint we work around.
    options.push({
      label: `Learning sprint — $${(floorDailyCents / 100).toFixed(0)}/day × 7 days`,
      daily_cents: floorDailyCents,
      duration_days: LEARNING_DAYS,
      total_cents: floorDailyCents * LEARNING_DAYS,
      why: `Clears Meta's 50 conversions per 7 days threshold — exits learning phase with usable performance signal.`,
    });
    const stretchedDays = recommendedDurationFromBudget({ dailyCents: stated.daily_cents, projectedCpaCents });
    options.push({
      label: `Stretched at $${(stated.daily_cents / 100).toFixed(0)}/day for ${stretchedDays} days`,
      daily_cents: stated.daily_cents,
      duration_days: stretchedDays,
      total_cents: stated.daily_cents * stretchedDays,
      why: `Honors your stated $${(stated.daily_cents / 100).toFixed(0)}/day. Below the learning floor — Meta needs roughly ${stretchedDays} days at this pace to see 50 conversions, which is past the 7-day learning window. Expect Learning Limited delivery.`,
    });
  } else if (stated.total_cents && !stated.daily_cents && stated.period === "total") {
    kase = "total_only";
    statedShape = "total";
    // Primary = learning sprint at the floor (clears Meta's 50/7). Secondary =
    // spread-the-total options. The user's question is "how do I best spend
    // $T?"; the answer starts with "first clear learning at $F/day".
    if (learningPassthrough && learningPassthrough.clears_learning_phase) {
      options.push({
        label: `Learning sprint — $${(floorDailyCents / 100).toFixed(0)}/day × 7 days`,
        daily_cents: floorDailyCents,
        duration_days: LEARNING_DAYS,
        total_cents: floorDailyCents * LEARNING_DAYS,
        why: `Clears Meta's 50 conversions per 7 days threshold. Uses $${((floorDailyCents * LEARNING_DAYS) / 100).toFixed(0)} of your $${(stated.total_cents / 100).toFixed(0)} total; the remaining $${((stated.total_cents - floorDailyCents * LEARNING_DAYS) / 100).toFixed(0)} extends the run on cleared signal.`,
      });
    }
    const aggressiveDaily = Math.round(stated.total_cents / 4);
    const conservativeDaily = Math.round(stated.total_cents / 7);
    options.push({
      label: `Spend all $${(stated.total_cents / 100).toFixed(0)} over 7 days — $${(conservativeDaily / 100).toFixed(0)}/day`,
      daily_cents: conservativeDaily,
      duration_days: 7,
      total_cents: stated.total_cents,
      why: `Uses your full total in one learning window. ${conservativeDaily >= floorDailyCents ? "Clears the 50/7 threshold." : "Below the learning floor — expect Learning Limited delivery."}`,
    });
    options.push({
      label: `Aggressive — $${(aggressiveDaily / 100).toFixed(0)}/day × 4 days`,
      daily_cents: aggressiveDaily,
      duration_days: 4,
      total_cents: stated.total_cents,
      why: "Faster signal, higher concentration on a single creative landing. Riskier if the creative misses.",
    });
  } else if (
    (stated.period === "weekly" || stated.period === "monthly")
    && stated.total_cents != null
    && !stated.daily_cents
  ) {
    // User stated a weekly/monthly rate ("$500/week", "$5000/month"). The
    // strategic move is to anchor on Meta's 50/7 threshold, not on the
    // arithmetic ÷7 or ÷30 of the stated number.
    const divisor = stated.period === "weekly" ? 7 : 30;
    const dailyEquivCents = Math.round(stated.total_cents / divisor);
    const belowFloor = floorDailyCents > 0 && dailyEquivCents < floorDailyCents * FLOOR_TOO_LOW_RATIO;
    kase = stated.period === "weekly" ? "weekly_period" : "monthly_period";
    statedShape = stated.period;
    weeklyOrMonthlyDailyEquivCents = dailyEquivCents;
    weeklyOrMonthlyBelowFloor = belowFloor;
    const periodLabel = stated.period === "weekly" ? "week" : "month";

    if (belowFloor) {
      // PRIMARY: learning sprint at floor, using a chunk of the period budget.
      // SECONDARY: stay at stated pace (honest about Learning Limited consequence).
      if (learningPassthrough) {
        const sprintCost = floorDailyCents * LEARNING_DAYS;
        const remainingCents = stated.total_cents - sprintCost;
        const remainingNote = remainingCents > 0
          ? ` Uses $${(sprintCost / 100).toFixed(0)} of your $${(stated.total_cents / 100).toFixed(0)}/${periodLabel}; the remaining $${(remainingCents / 100).toFixed(0)} extends the run on cleared learnings.`
          : ` Uses your full $${(stated.total_cents / 100).toFixed(0)}/${periodLabel} budget.`;
        options.push({
          label: `Learning sprint — $${(floorDailyCents / 100).toFixed(0)}/day × 7 days`,
          daily_cents: floorDailyCents,
          duration_days: LEARNING_DAYS,
          total_cents: sprintCost,
          why: `Clears Meta's 50 conversions per 7 days threshold so the ad set exits learning phase.${remainingNote}`,
        });
      }
      const stretchedDays = recommendedDurationFromBudget({ dailyCents: dailyEquivCents, projectedCpaCents });
      options.push({
        label: `Stretched at $${(dailyEquivCents / 100).toFixed(0)}/day (your $${(stated.total_cents / 100).toFixed(0)}/${periodLabel} ÷ ${divisor})`,
        daily_cents: dailyEquivCents,
        duration_days: stretchedDays,
        total_cents: dailyEquivCents * stretchedDays,
        why: `$${(stated.total_cents / 100).toFixed(0)}/${periodLabel} ÷ ${divisor} = $${(dailyEquivCents / 100).toFixed(0)}/day. Below the learning floor — Meta needs about ${stretchedDays} days at this pace to see 50 conversions, past the 7-day window. Expect Learning Limited delivery.`,
      });
    } else {
      // User's stated pace already clears the learning floor — just translate
      // and confirm. Still cite the 50/7 anchor.
      options.push({
        label: `$${(dailyEquivCents / 100).toFixed(0)}/day × 7 days (your $${(stated.total_cents / 100).toFixed(0)}/${periodLabel} ÷ ${divisor})`,
        daily_cents: dailyEquivCents,
        duration_days: LEARNING_DAYS,
        total_cents: dailyEquivCents * LEARNING_DAYS,
        why: `$${(stated.total_cents / 100).toFixed(0)}/${periodLabel} works out to $${(dailyEquivCents / 100).toFixed(0)}/day — comfortably above the learning floor (clears Meta's 50 conversions per 7 days threshold).`,
      });
    }
  } else if (stated.vague_descriptor) {
    kase = "vague";
    statedShape = "vague";
  } else if (stated.daily_cents != null) {
    statedShape = "daily";
    if (frontload.eligible) {
      kase = "frontload_eligible";
      statedShape = "frontload";
    }
  } else if (stated.period === "weekly" || stated.period === "monthly") {
    statedShape = stated.period;
  }

  // Recommended trio — what Blot proposes by default, regardless of case.
  // For below_floor and total_only, the options array carries the actual
  // user-facing choices; this trio is the "what Blot would pick." For the
  // default case, this IS the only recommendation.
  // For weekly_period / monthly_period: Blot recommends the floor when the
  // user's daily-equivalent falls below it (safer call); otherwise it honors
  // the user's stated pace by recommending its daily-equivalent.
  let recommendedDailyCents;
  if (kase === "weekly_period" || kase === "monthly_period") {
    recommendedDailyCents = weeklyOrMonthlyBelowFloor
      ? floorDailyCents
      : weeklyOrMonthlyDailyEquivCents;
  } else if (stated.daily_cents != null && kase !== "daily_below_floor" && kase !== "total_only") {
    recommendedDailyCents = stated.daily_cents;
  } else {
    recommendedDailyCents = floorDailyCents;
  }
  const recommendedDurationDays = stated.duration_days
    ?? (stated.deadline ? Math.max(1, Math.ceil((new Date(stated.deadline) - new Date()) / (1000 * 60 * 60 * 24))) : null)
    ?? recommendedDurationFromBudget({ dailyCents: recommendedDailyCents, projectedCpaCents });
  const recommendedTotalCents = recommendedDailyCents * recommendedDurationDays;

  // For default + frontload_eligible cases, expose both lanes as chips.
  if (kase === "default" || kase === "frontload_eligible") {
    options.push({
      label: kase === "frontload_eligible" ? "Steady — recommended" : "Steady learning",
      daily_cents: recommendedDailyCents,
      duration_days: LEARNING_DAYS,
      total_cents: recommendedDailyCents * LEARNING_DAYS,
      why: "Standard 7-day learning window with kill rules.",
    });
    if (frontload.eligible) {
      options.push({
        label: "Frontload — faster decision",
        daily_cents: frontload.daily_cents,
        duration_days: frontload.duration_days,
        total_cents: frontload.daily_cents * frontload.duration_days,
        why: frontload.reason,
      });
    }
  }

  return {
    case: kase,
    recommended_daily_cents: recommendedDailyCents,
    recommended_duration_days: recommendedDurationDays,
    recommended_total_cents: recommendedTotalCents,
    total_cash_cents: totalCashCents,
    learning_passthrough: learningPassthrough,
    ...riskRules,
    frontload_option: frontload,
    options,
    warnings,
    honored_user_inputs: honored,
    stated_shape: statedShape,
  };
}
