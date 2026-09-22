/**
 * Inferred plan generator — runs deterministic playbook checks against an
 * existing Meta campaign and produces a plan_data document with an
 * `assessment` block ready for Blot's Summary + Plan tab consumption.
 *
 * No LLM. Every claim is grounded in playbook thresholds + actual metrics.
 *
 * Inputs:
 *   - campaign:       transformed Meta campaign (camelCase shape from
 *                     services/meta/campaigns/transform.js)
 *   - freshData:      output of fetchFreshCampaignData() — has lifetime,
 *                     last7Days, campaignDetail, dailyTrend, adSetSummaries
 *   - brandKit:       business_profiles row (industry, margin, aov)
 *   - benchmarks:     resolved 3-layer benchmark cascade (or null)
 */

import { detectLifecycleStage, LIFECYCLE_THRESHOLDS } from "@/playbooks/campaignLifecyclePlaybook";
import { detectFrequencyFatigue, FATIGUE_THRESHOLDS } from "@/playbooks/creativeFatiguePlaybook";
import { buildGamePlan } from "@/lib/ads/business/buildGamePlan";
import { seedLivingState } from "@/lib/ads/plan/livingState";

const FALLBACK_LEARNING_THRESHOLD = LIFECYCLE_THRESHOLDS.learningPhaseEvents; // 50

export function generateInferredPlan({ campaign, freshData, brandKit, benchmarks }) {
  const lifetime = freshData?.lifetime || null;
  const last7 = freshData?.last7Days || null;
  const detail = freshData?.campaignDetail || null;
  const trend = freshData?.dailyTrend || null;

  const observed = buildObserved({ campaign, lifetime, last7, detail });
  const targets = buildTargets({ campaign, brandKit, benchmarks });
  const lifecycle = freshData ? detectLifecycleStage(freshData, null) : { primaryStage: "optimizing", primaryEvidence: "No live data — defaulting to optimizing", alerts: [] };

  const alerts = [...(lifecycle.alerts || [])];

  // Margin viability: if user margin known and CPA materially exceeds it,
  // surface as a concern (separate from the lifecycle stage waterfall).
  const marginAlert = checkMarginViability(observed.cpa_cents, targets.cpa_cents);
  if (marginAlert) alerts.push(marginAlert);

  // Frequency fatigue — already covered by lifecycle's declining branch but we
  // add an explicit signal so the assessment can name it specifically.
  const frequencyAlert = checkFrequencyFatigue(observed.frequency);
  if (frequencyAlert) alerts.push(frequencyAlert);

  const assessment = buildAssessment({ lifecycle, observed, targets, marginAlert, frequencyAlert, brandKit });

  const recommendations = buildRecommendations({ assessment, lifecycle, observed, targets });

  // Back-cast a predictions block from observed metrics so evaluateCheckpoints
  // can compute variance against something. For an existing imported campaign
  // we don't have the user's pre-launch projection — we use observed-as-baseline,
  // which means initial variance is 0 and only future drift surfaces.
  const predictions = {
    breakEvenCpaCents: targets.cpa_cents || observed.cpa_cents || null,
    projectedRoas: targets.roas || observed.roas || null,
    projectedConversions: observed.conversions || 0,
    totalSpendCents: observed.spend_cents || 0,
  };

  // Build game_plan (checkpoints + contingencies + scale/pause rules) so the
  // monitoring pipeline treats this like a Blot-authored plan. Past checkpoints
  // are tagged back_filled so evaluateCheckpoints can persist them once for
  // History without re-firing notifications.
  const durationDays = Math.max(observed.days_running || 0, 14);
  const baseGamePlan = buildGamePlan({
    durationDays,
    userExperienceLevel: "experienced",
    audienceStrategy: "cold",
    optimizationEvent: campaign.objective === "OUTCOME_LEADS" ? "LEAD" : "PURCHASE",
    hasPixel: false,
    targetCpaCents: predictions.breakEvenCpaCents,
    expectedCpaCents: predictions.breakEvenCpaCents,
    objective: campaign.objective || null,
  });
  const daysRunning = observed.days_running || 0;
  const game_plan = {
    ...baseGamePlan,
    launch_date: campaign.startTime || null,
    checkpoints: (baseGamePlan.checkpoints || []).map((cp) => ({
      ...cp,
      back_filled: cp.day < daysRunning,
    })),
    next_checkpoint_day: (baseGamePlan.checkpoints || []).find((cp) => cp.day >= daysRunning)?.day || null,
  };

  // Seed the living-document thread so the ledger EXISTS from the first analysis
  // instead of waiting for the first LLM plan_update. Grounded in the same watch
  // conditions the monitor derives, so prose + triggers never drift. Returns null
  // when the objective is unknown — readLivingState handles that.
  /**
   * ⚠️ PASSED AS THE GOAL, NOT THE BREAK-EVEN, BECAUSE THAT IS WHAT IT IS. `predictions
   * .breakEvenCpaCents` is `targets.cpa_cents || observed.cpa_cents` — an imported campaign's
   * target or its own observed cost, per the observed-as-baseline note above. Nobody told us this
   * business's margin or close rate, so it is not a profit line, and sending it down the
   * break-even branch had the Monitoring copy tell the owner their "economics are not clearing"
   * against a bar that was simply what the campaign already costs.
   *
   * As the goal it reads correctly ("above the $X goal ... tell Blot what share of leads become
   * customers and it can say whether that is profitable"), which is also the ask that would turn
   * it into a real profit line.
   */
  const living_state = seedLivingState({
    objective: campaign.objective || null,
    goalCostPerResultCents: predictions.breakEvenCpaCents,
  });

  return {
    // Identity
    source: "meta_inferred",
    campaign_name: campaign.name || "Imported campaign",
    meta_campaign_id: campaign.id,
    objective: campaign.objective || null,

    // Living-document thread (P7) — seeded deterministically for imported plans.
    living_state,

    // Config snapshot
    budget_cents: campaign.dailyBudget || campaign.lifetimeBudget || null,
    budget_period: campaign.dailyBudget ? "daily" : campaign.lifetimeBudget ? "lifetime" : null,
    schedule: {
      start_date: campaign.startTime || null,
      end_date: campaign.endTime || null,
      duration_days: estimateDurationDays(campaign),
    },

    // From brand kit (when available)
    margin_percent: brandKit?.profit_margin_percent ?? null,
    aov_cents: brandKit?.aov_cents_override ?? null,

    // The verdict — what feeds Blot's Summary
    assessment,

    // Numbers backing the verdict
    observed,

    // Playbook-derived expectations
    targets,

    // Surfaced concerns
    alerts,

    // Recommended actions (separate from cron-generated lifecycle_actions —
    // these are plan-level recommendations grounded in the assessment)
    recommendations,

    // Monitoring scaffolding — gives evaluateCheckpoints something to watch
    // against on subsequent cron runs. predictions back-cast from observed,
    // game_plan back-dated from campaign.startTime.
    predictions,
    game_plan,

    // Audit
    built_at: new Date().toISOString(),
    built_by: "meta_inferred_generator_v3_cents_fix",
  };
}

// ── Observed metrics block ─────────────────────────────────────────

function buildObserved({ campaign, lifetime, last7, detail }) {
  const daysRunning = estimateDaysRunning(campaign);
  // Meta service layer (insights.js:369-379) ALREADY converts spend/cpc/cpm/cpp
  // from dollar strings to cents via parseFloat(x) * 100. So lifetime.spend
  // is already an integer cent count — DO NOT multiply again here. The earlier
  // `Math.round(lifetime.spend * 100)` was a 100x bug (e.g. $506 → 5,066,600
  // pseudo-cents → rendered as "$50,666").
  const spendCents = lifetime?.spend ?? 0;
  const conversions = lifetime?.conversions ?? 0;
  const cpaCents = conversions > 0 ? Math.round(spendCents / conversions) : null;
  // True active days — how many days the campaign actually spent vs how
  // long the row has existed in Meta. fetchFreshData computes this from
  // spend / dailyBudget on summarizeCampaignDetail. For a campaign that
  // ran for 100 days then went dormant for 100 more, days_running = 200
  // but days_active ≈ 100. The editorial Overview should anchor to active.
  const daysActive = detail?.activityRatio?.estimatedDaysActive ?? null;
  return {
    days_running: daysRunning,
    days_active: daysActive,
    days_dormant: detail?.daysDormant ?? 0,
    spend_cents: spendCents,
    conversions,
    cpa_cents: cpaCents,
    roas: lifetime?.roas ?? null,
    ctr_pct: lifetime?.ctr ?? 0,
    cpc_cents: lifetime?.cpc ?? 0,
    cpm_cents: lifetime?.cpm ?? 0,
    frequency: lifetime?.frequency ?? 0,
    last7_spend_cents: last7?.spend ?? 0,
    last7_conversions: last7?.conversions ?? 0,
    daily_budget_cents: campaign.dailyBudget ?? null,
  };
}

// ── Targets block ──────────────────────────────────────────────────

function buildTargets({ campaign, brandKit, benchmarks }) {
  const margin = brandKit?.profit_margin_percent ?? null;
  const aov = brandKit?.aov_cents_override ?? null;

  // Margin-derived CPA floor: if margin% known and AOV known, max CPA before
  // unprofitable = margin% * AOV. This is the plan target when we have it.
  let cpaTargetCents = null;
  if (margin != null && aov != null) {
    cpaTargetCents = Math.round((margin / 100) * aov);
  }
  // Fallback to benchmark median if no margin info.
  if (cpaTargetCents == null && benchmarks?.median_cpa_cents) {
    cpaTargetCents = benchmarks.median_cpa_cents;
  }

  // Break-even ROAS = 1 / (margin / 100). Above 1.0 = profitable.
  const roasTarget = margin ? Math.max(1.0, 100 / margin) : null;

  return {
    cpa_cents: cpaTargetCents,
    roas: roasTarget,
    frequency_max: FATIGUE_THRESHOLDS.FREQ_PROSPECTING, // 3.0
    learning_phase_conversions: FALLBACK_LEARNING_THRESHOLD, // 50
    daily_budget_floor_cents: 2000, // $20/day — playbook minimum
  };
}

// ── Margin viability check ─────────────────────────────────────────

function checkMarginViability(cpaCents, marginCpaTargetCents) {
  if (!cpaCents || !marginCpaTargetCents) return null;
  const ratio = cpaCents / marginCpaTargetCents;
  if (ratio >= 1.5) {
    return {
      key: "margin_unviable",
      severity: "critical",
      message: `CPA $${(cpaCents / 100).toFixed(0)} is ${ratio.toFixed(1)}× your margin floor ($${(marginCpaTargetCents / 100).toFixed(0)}). Every conversion loses money at this rate.`,
    };
  }
  if (ratio >= 1.1) {
    return {
      key: "margin_squeezed",
      severity: "warning",
      message: `CPA $${(cpaCents / 100).toFixed(0)} is ${ratio.toFixed(2)}× your margin floor ($${(marginCpaTargetCents / 100).toFixed(0)}). Profit per conversion is thin.`,
    };
  }
  return null;
}

// ── Frequency fatigue check ────────────────────────────────────────

function checkFrequencyFatigue(frequency) {
  if (!frequency) return null;
  const result = detectFrequencyFatigue(frequency, false);
  if (!result?.fatigued) return null;
  return {
    key: "frequency_fatigue",
    severity: "warning",
    message: `Frequency ${frequency.toFixed(1)}× exceeds the ${FATIGUE_THRESHOLDS.FREQ_PROSPECTING}× cold-audience threshold. Refresh creative or broaden the audience.`,
  };
}

// ── Assessment builder ─────────────────────────────────────────────

function buildAssessment({ lifecycle, observed, targets, marginAlert, frequencyAlert, brandKit }) {
  const stage = lifecycle.primaryStage;

  // Critical states first — these override everything else.
  if (marginAlert?.severity === "critical") {
    return {
      tone: "critical",
      headline: "Stop the bleed",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: marginAlert.message,
      recommendation: "Pause this campaign. CPA exceeds your margin floor — every conversion loses money. Don't try to optimize your way out; restart with a new campaign at a higher budget or different angle.",
      reasoning: "Margin viability check (Blot playbook): when CPA ≥ 1.5× margin-derived target, the campaign cannot become profitable through optimization.",
    };
  }

  if (stage === "dormant") {
    return {
      tone: "concern",
      headline: "Don't reboot — start fresh",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: `Campaign has been dormant ${observed.days_dormant} days. Meta's learning phase has reset — resuming this campaign starts from scratch with worse priors than a fresh one.`,
      recommendation: "Create a new campaign duplicating the structure. Plan for $20/day minimum, 3+ creatives, and 5–7 days of learning cost.",
      reasoning: "Lifecycle playbook (dormant stage): Meta favors new campaign IDs over resumed ones after 7+ days of inactivity.",
    };
  }

  if (stage === "declining") {
    const concern = frequencyAlert
      ? frequencyAlert.message
      : "Recent performance is dropping — CPA rising or CTR falling vs the prior window.";
    return {
      tone: "concern",
      headline: "Performance is fading",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: concern,
      recommendation: frequencyAlert
        ? "Refresh creative or expand the audience by 30%. Don't raise budget — that accelerates fatigue."
        : "Review which ad set or creative is dragging the average. Pause the worst, shift budget to the winner.",
      reasoning: "Lifecycle playbook (declining stage) + creative fatigue rules.",
    };
  }

  if (stage === "learning") {
    return {
      tone: "watch",
      headline: "Still in learning",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: `Ad sets are still in the learning phase (${targets.learning_phase_conversions} conversions in 7 days needed). CPAs will be higher and noisier until this completes.`,
      recommendation: "Hold steady. Do not edit budget or creative — that resets learning. Give it 7 more days or 50 more conversions before evaluating.",
      reasoning: "Meta's learning phase needs ~50 optimization events. Edits during this window restart the clock.",
    };
  }

  if (stage === "scaling") {
    return {
      tone: "good",
      headline: "Hitting plan triggers",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: marginAlert?.message || "None — performance is meeting scale criteria.",
      recommendation: "Approve the scale recommendation in the Actions list (max +20%, then 3-day cooldown). Don't exceed 20% per change — that triggers learning reset.",
      reasoning: "Scaling playbook: ROAS ≥ 1.5× break-even with stable performance qualifies for incremental scale.",
    };
  }

  // Optimizing — default healthy state. Tone depends on whether warnings exist.
  if (marginAlert || frequencyAlert) {
    const top = marginAlert || frequencyAlert;
    return {
      tone: "watch",
      headline: "Watch closely",
      lifecycle_stage: stage,
      lifecycle_evidence: lifecycle.primaryEvidence,
      primary_concern: top.message,
      recommendation: marginAlert
        ? "Margin is tight but viable. Keep monitoring; consider a creative refresh before frequency saturates."
        : "Frequency is climbing. Plan a creative refresh in the next 3–5 days.",
      reasoning: "Optimizing stage with at least one secondary playbook signal raised.",
    };
  }

  return {
    tone: "good",
    headline: "Performing in range",
    lifecycle_stage: stage,
    lifecycle_evidence: lifecycle.primaryEvidence,
    primary_concern: "No issues flagged.",
    recommendation: "Let it run. Monitor daily for fatigue and frequency creep.",
    reasoning: "Optimizing stage with no playbook signals raised.",
  };
}

// ── Recommendations block (plan-level, not cron lifecycle actions) ──

function buildRecommendations({ assessment, lifecycle, observed, targets }) {
  const recs = [];

  if (assessment.tone === "critical") {
    recs.push({
      key: "pause_unviable",
      priority: 1,
      title: "Pause this campaign",
      detail: "CPA exceeds margin floor — losses compound until paused.",
    });
  }

  if (assessment.lifecycle_stage === "dormant") {
    recs.push({
      key: "fresh_campaign",
      priority: 1,
      title: "Create a new campaign with this structure",
      detail: "Meta's learning is reset — a fresh campaign performs better than a resumed dormant one.",
    });
  }

  if (assessment.lifecycle_stage === "declining") {
    recs.push({
      key: "refresh_or_broaden",
      priority: 1,
      title: "Refresh creative or broaden the audience",
      detail: "Frequency is climbing or CTR is decaying. New stimuli stops the slide.",
    });
  }

  if (assessment.lifecycle_stage === "scaling") {
    recs.push({
      key: "scale_step",
      priority: 1,
      title: "Approve a +20% budget step",
      detail: "Hold the same structure; let learning settle for 3 days before the next step.",
    });
  }

  if (assessment.lifecycle_stage === "learning") {
    recs.push({
      key: "hold_during_learning",
      priority: 1,
      title: "Hold all edits",
      detail: "Edits restart the learning phase — wait for the 50-conversion threshold.",
    });
  }

  return recs;
}

// ── Helpers ────────────────────────────────────────────────────────

function estimateDaysRunning(campaign) {
  if (!campaign?.startTime) return null;
  const ms = Date.now() - new Date(campaign.startTime).getTime();
  if (Number.isNaN(ms) || ms < 0) return null;
  return Math.max(1, Math.floor(ms / 86400000));
}

function estimateDurationDays(campaign) {
  if (!campaign?.startTime || !campaign?.endTime) return null;
  const start = new Date(campaign.startTime).getTime();
  const end = new Date(campaign.endTime).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  return Math.max(1, Math.round((end - start) / 86400000));
}
