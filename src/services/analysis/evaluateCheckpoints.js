/**
 * Checkpoint evaluation for active campaign plans.
 *
 * Two concerns run on every cron cycle:
 *   1. Scheduled checkpoints — projected-vs-actual comparison at planned days
 *   2. Daily contingency checks — anomaly detection between checkpoints
 *
 * Time-aware: uses hoursSinceLaunch (not calendar days) so an 8pm launch
 * gets a full day of data before the first check, regardless of cron time.
 *
 * Writes to plan_checkpoints (single source of truth for campaign narrative).
 * Advances plan_data.game_plan.next_checkpoint_day after each checkpoint.
 */

import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { recordRestraint } from "@/services/analysis/recordRestraint";
import { maybeSendAlert } from "@/services/email/campaignAlerts";
import { writeProductLearnings } from "@/services/analysis/writeProductLearnings";
import { getRevertRules, evaluateScaleReadiness, getScaleThresholds } from "@/playbooks/scalingDecisionPlaybook";
import { renewOrCreateNotification } from "@/lib/ads/business/shouldSurfaceRecommendation";
// v5 Phase F — analyzer + persistence helpers (gated behind isV5Plan)
import { isV5Plan } from "@/hooks/plan/planViewModel";
import { runV5Analyzer } from "@/services/analysis/v5/analyzer";
import { upsertV5Findings, upsertV5Recommendations } from "@/services/analysis/lifecycleUpsert";

// ── Thresholds ──

// Base variance thresholds (percentage points)
const THRESHOLDS = {
  on_track: 20,       // within 20% of projected
  watch: 40,          // 20-40% worse than projected
  // >40% = underperforming
  outperforming: -20,  // 20%+ better than projected (negative variance = good)
};

// Early checkpoints get wider tolerance (less data = more noise)
const AGE_MULTIPLIERS = {
  1: 1.8,   // day 1: very noisy
  3: 1.5,   // day 3: still noisy
  7: 1.2,   // day 7: learning phase boundary
  14: 1.0,  // day 14+: real signal
};

function getAgeMultiplier(checkpointDay) {
  if (checkpointDay <= 1) return AGE_MULTIPLIERS[1];
  if (checkpointDay <= 3) return AGE_MULTIPLIERS[3];
  if (checkpointDay <= 7) return AGE_MULTIPLIERS[7];
  return AGE_MULTIPLIERS[14];
}

// Minimum hours since launch before evaluating a checkpoint day
// Ensures a full reporting cycle of data exists
function minHoursForDay(day) {
  return (day * 24) - 4; // 4-hour grace (Meta reporting lag)
}

// ── Main entry point ──

/**
 * Evaluate checkpoints for all active plans belonging to a user.
 * Called from processUser.js after health scoring + diagnosis.
 */
export async function evaluateCheckpoints(adminClient, userId, campaignIds) {
  const now = new Date();

  // Phase 4I.2: timed-pause watcher. Independent of plans/launch_date —
  // fires whenever now() >= any campaign's scheduled resume_at.
  try {
    await evaluateScheduledResumes(adminClient, userId);
  } catch (err) {
    console.error(`[cron] Scheduled-resume evaluation failed for user ${userId}:`, err.message);
  }

  // Fetch all pushed plans for this user. We deliberately do NOT filter by
  // campaignIds (the list of campaigns Meta returned data for in this cron
  // cycle): a paused or low-delivery campaign still deserves revert / proactive
  // scale checks against its stored scaling_history and metrics. Downstream
  // functions self-gate on data availability, so this is safe.
  const { data: plans } = await adminClient
    .from("campaign_plans")
    .select("id, campaign_id, plan_data, version, status")
    .eq("user_id", userId)
    .eq("status", "pushed");

  if (!plans || plans.length === 0) return;

  for (const plan of plans) {
    const gamePlan = plan.plan_data?.game_plan;
    const v5 = isV5Plan(plan.plan_data);

    // Scheduled checkpoints + contingencies require a launch_date (they compare
    // against planned day-N markers). Revert + proactive scale watchers do NOT
    // — they trigger off scaling_history entries and live metrics, which are
    // independent of how long the plan has been live. Gate them separately so
    // a plan without launch_date metadata still gets revert/scale evaluation.
    if (gamePlan?.launch_date) {
      const launchDate = new Date(gamePlan.launch_date);
      const hoursSinceLaunch = (now - launchDate) / (1000 * 60 * 60);
      if (hoursSinceLaunch >= 0) {
        await evaluateScheduledCheckpoints(
          adminClient, userId, plan, gamePlan, hoursSinceLaunch, now,
        );
        // v5 plans skip the legacy 5 hardcoded contingency triggers — the
        // diagnostic tree replaces them per master §10/§11. v4 plans continue
        // to flow through evaluateContingencies unchanged (master §23 deferral).
        if (!v5) {
          await evaluateContingencies(
            adminClient, userId, plan, gamePlan, hoursSinceLaunch, now,
          );
        }
      }
    }

    // v5 Phase F — diagnostic tree analyzer (master §11). Runs even without
    // launch_date because branches like input_drift / observability_failure are
    // independent of campaign age. Tracer-bullet: only hook_failure wired in
    // analyzer skeleton; breadth follows.
    if (v5) {
      try {
        await runV5AnalyzerForPlan(adminClient, userId, plan);
      } catch (err) {
        console.error(`[cron] v5 analyzer failed for plan ${plan.id}:`, err.message);
      }
    }

    // Phase 4E: these run for every pushed plan, launch_date or not.
    await evaluateRevertConditions(adminClient, userId, plan);
    await evaluateProactiveScale(adminClient, userId, plan);

    // Stamp last_analyzed_at on every pushed plan we evaluated this cycle —
    // even when no watcher fired, the editorial Overview should reflect that
    // Blot looked. Scheduled-checkpoint path already stamps inside its own
    // update; this catches plans whose only signal this cycle was contingency,
    // revert, or proactive-scale (none of which otherwise touch the row).
    await adminClient
      .from("campaign_plans")
      .update({ last_analyzed_at: new Date().toISOString() })
      .eq("id", plan.id);
  }
}

// ── v5 analyzer orchestration (Phase F) ──

/**
 * Glue between cron loop and the pure runV5Analyzer. Reads observed metrics
 * + pixel health + recent actions; calls analyzer; persists findings +
 * recommendations. Side effects live here — analyzer stays pure per master §11.
 *
 * Tracer-bullet wiring: only hook_failure populates findings today; breadth
 * pass adds checkpoint recompute, drift detection, conflict persistence,
 * folklore log emit.
 */
async function runV5AnalyzerForPlan(adminClient, userId, plan) {
  const campaignId = plan.campaign_id;

  // Observed: latest day campaign-level rates from buildDiagnosisMetrics
  // shape. For tracer-bullet we read the most recent campaign_metrics_daily
  // row and synthesize a minimal observed payload; breadth pass extends to
  // the full {window, aggregates, rates, delivery, perAd, breakdowns} shape.
  const { data: recentMetrics } = await adminClient
    .from("campaign_metrics_daily")
    .select("date, impressions, clicks, conversions, hook_rate_pct, ctr, ctr_pct, lpv_per_click_pct, atc_per_lpv_pct, purchase_per_atc_pct")
    .eq("user_id", userId).eq("campaign_id", campaignId).eq("entity_type", "campaign")
    .order("date", { ascending: false }).limit(1).maybeSingle();

  const observed = {
    window: recentMetrics?.date ? { end_date: recentMetrics.date } : null,
    aggregates: {
      impressions: Number(recentMetrics?.impressions || 0),
      clicks: Number(recentMetrics?.clicks || 0),
      conversions: Number(recentMetrics?.conversions || 0),
    },
    rates: {
      hook_rate_pct: recentMetrics?.hook_rate_pct ?? null,
      ctr_pct: recentMetrics?.ctr_pct ?? recentMetrics?.ctr ?? null,
      lpv_per_click_pct: recentMetrics?.lpv_per_click_pct ?? null,
      atc_per_lpv_pct: recentMetrics?.atc_per_lpv_pct ?? null,
      purchase_per_atc_pct: recentMetrics?.purchase_per_atc_pct ?? null,
    },
    perAd: [],
  };

  // Latest pixel_health_snapshots row (Phase D writes weekly)
  const pixelId = plan.plan_data?.source_inputs_snapshot?.pixel_id;
  let pixelHealth = null;
  if (pixelId) {
    const { data } = await adminClient
      .from("pixel_health_snapshots")
      .select("snapshot_date, emq_scores, capi_coverage, last_fired_per_event")
      .eq("user_id", userId).eq("pixel_id", pixelId)
      .order("snapshot_date", { ascending: false }).limit(1).maybeSingle();
    pixelHealth = data || null;
  }

  // Recent actions for the suppression gate (lifecycle_actions with
  // suppression_until > now()). Master §15: analyzer drops findings whose
  // stage matches recentActions[*].signal_data.suppress_findings_on.
  const { data: recentActions } = await adminClient
    .from("lifecycle_actions")
    .select("id, action_type, signal_data, suppression_until")
    .eq("user_id", userId).eq("campaign_id", campaignId)
    .gt("suppression_until", new Date().toISOString());

  const result = runV5Analyzer({
    plan,
    observed,
    pixelHealth,
    recentActions: recentActions || [],
  });

  if (result.skipped) return;

  // Persist findings + recommendations
  await upsertV5Findings(adminClient, { userId, campaignId, findings: result.findings || [] });
  await upsertV5Recommendations(adminClient, { userId, campaignId, findings: result.findings || [] });

  // Stamp last_analyzed_at on the plan row
  await adminClient
    .from("campaign_plans")
    .update({ last_analyzed_at: new Date().toISOString() })
    .eq("id", plan.id);
}

// ── Scheduled checkpoint evaluation ──

async function evaluateScheduledCheckpoints(
  adminClient, userId, plan, gamePlan, hoursSinceLaunch, now,
) {
  const checkpoints = gamePlan.checkpoints || [];
  if (checkpoints.length === 0) return;

  // Fetch already-created checkpoint rows for this plan (scheduled only)
  const { data: existing } = await adminClient
    .from("plan_checkpoints")
    .select("checkpoint_day, checkpoint_type")
    .eq("plan_id", plan.id)
    .neq("checkpoint_type", "contingency_alert");

  const createdDays = new Set((existing || []).map((r) => r.checkpoint_day));

  // Find due checkpoints: enough time elapsed AND not already created
  const dueCheckpoints = checkpoints.filter(
    (cp) => hoursSinceLaunch >= minHoursForDay(cp.day) && !createdDays.has(cp.day),
  );

  if (dueCheckpoints.length === 0) return;

  // Aggregate actual metrics from launch to now
  const launchDateStr = gamePlan.launch_date.split("T")[0];
  const actual = await aggregateActualMetrics(
    adminClient, userId, plan.campaign_id, launchDateStr,
  );

  const projected = plan.plan_data?.predictions || {};

  for (const cp of dueCheckpoints) {
    const variance = computeVariance(projected, actual, plan.plan_data);
    const multiplier = getAgeMultiplier(cp.day);
    const assessment = assessPerformance(variance, cp.type, multiplier, actual);
    const recommendation = buildRecommendation(cp.type, assessment, variance, actual, projected);

    // Insert checkpoint row
    await adminClient.from("plan_checkpoints").insert({
      plan_id: plan.id,
      campaign_id: plan.campaign_id,
      user_id: userId,
      checkpoint_day: cp.day,
      checkpoint_type: cp.type,
      checkpoint_date: now.toISOString(),
      projected_metrics: projected,
      actual_metrics: actual,
      variance,
      assessment: assessment.verdict,
      recommendation: recommendation.text,
      reasoning: {
        ...assessment,
        recommendation_detail: recommendation,
        checkpoint_description: cp.description,
        hours_since_launch: Math.round(hoursSinceLaunch),
        age_multiplier: multiplier,
      },
      status: "complete",
    });

    // Audit log
    await appendAuditEntry(adminClient, plan.id, {
      action: "checkpoint_evaluated",
      version: plan.version || 1,
      trigger: `checkpoint:day_${cp.day}_${cp.type}`,
      action_type: "blot_auto",
      by: "blot",
      checkpoint_day: cp.day,
      assessment: assessment.verdict,
    });

    // Notification — suppressed for back-filled checkpoints. When a Meta-imported
    // campaign is first analyzed, its past checkpoints (day < days_running) are
    // back-dated so the Overview's History section has context, but firing
    // notifications retroactively would dump 5–10 alerts in the user's tray.
    if (!cp.back_filled) {
      await createCheckpointNotification(
        adminClient, userId, plan.campaign_id, cp, assessment, recommendation,
      );
    }

    // Product learnings: preliminary at strategy_decision, final at wrap_up
    if (cp.type === "strategy_decision" || cp.type === "wrap_up") {
      try {
        await writeProductLearnings(adminClient, {
          userId,
          plan,
          trigger: cp.type,
        });
      } catch (err) {
        console.error(`[checkpoint] writeProductLearnings failed for plan ${plan.id}:`, err.message);
      }
    }
  }

  // Advance next_checkpoint_day to the next unprocessed checkpoint
  const allProcessedDays = new Set([
    ...createdDays,
    ...dueCheckpoints.map((cp) => cp.day),
  ]);
  const nextCheckpoint = checkpoints
    .filter((cp) => !allProcessedDays.has(cp.day))
    .sort((a, b) => a.day - b.day)[0];

  const updatedGamePlan = {
    ...gamePlan,
    next_checkpoint_day: nextCheckpoint?.day || null,
  };

  await adminClient
    .from("campaign_plans")
    .update({
      plan_data: { ...plan.plan_data, game_plan: updatedGamePlan },
      last_analyzed_at: new Date().toISOString(),
    })
    .eq("id", plan.id);
}

// ── Daily contingency evaluation ──

/**
 * @deprecated since 5.0 — Legacy v4 contingency triggers (cpa_above_150pct,
 * etc.). v5 plans skip this path and run the diagnostic tree under
 * src/services/analysis/v5/branches/ instead. Removed in v5.1 once v4 plans
 * are migrated or sunset per master §23.
 */

async function evaluateContingencies(
  adminClient, userId, plan, gamePlan, hoursSinceLaunch, now,
) {
  // Only run contingencies after 24 hours (need at least 1 day of data)
  if (hoursSinceLaunch < 20) return;

  const contingencies = gamePlan.contingencies || [];
  if (contingencies.length === 0) return;

  const daysSinceLaunch = Math.floor(hoursSinceLaunch / 24);
  const launchDateStr = gamePlan.launch_date.split("T")[0];

  // Check which contingencies already fired today (avoid duplicate alerts)
  const todayStr = now.toISOString().split("T")[0];
  const { data: todayAlerts } = await adminClient
    .from("plan_checkpoints")
    .select("reasoning")
    .eq("plan_id", plan.id)
    .eq("checkpoint_type", "contingency_alert")
    .gte("created_at", `${todayStr}T00:00:00Z`);

  const firedToday = new Set(
    (todayAlerts || []).map((a) => a.reasoning?.trigger).filter(Boolean),
  );

  // Fetch recent metrics for contingency checks
  const trailing3Days = new Date(now);
  trailing3Days.setDate(trailing3Days.getDate() - 3);
  const trailing3Str = trailing3Days.toISOString().split("T")[0];

  const { data: recentRows } = await adminClient
    .from("campaign_metrics_daily")
    .select("date, spend_cents, conversions, conversion_value_cents, impressions, clicks, cpm_cents, ctr, roas, frequency")
    .eq("user_id", userId)
    .eq("campaign_id", plan.campaign_id)
    .eq("entity_type", "campaign")
    .gte("date", trailing3Str)
    .order("date", { ascending: true });

  const recent = recentRows || [];
  if (recent.length === 0) return;

  const predictions = plan.plan_data?.predictions || {};
  const targetCpaCents = predictions.breakEvenCpaCents || 0;
  const totalConversions = recent.reduce((s, r) => s + (r.conversions || 0), 0);
  const totalSpend = recent.reduce((s, r) => s + (r.spend_cents || 0), 0);
  const recentCpa = totalConversions > 0 ? Math.round(totalSpend / totalConversions) : null;
  const avgFrequency = recent.reduce((s, r) => s + (r.frequency || 0), 0) / recent.length;
  const avgCtr = recent.reduce((s, r) => s + (r.ctr || 0), 0) / recent.length;

  // Also fetch all-time conversions for zero-conversion check
  const allActual = await aggregateActualMetrics(
    adminClient, userId, plan.campaign_id, launchDateStr,
  );

  for (const c of contingencies) {
    if (firedToday.has(c.trigger)) continue;

    const triggered = checkContingencyTrigger(c.trigger, {
      recentCpa, targetCpaCents, daysSinceLaunch,
      totalConversionsAllTime: allActual.conversions,
      avgFrequency, avgCtr, recent,
      optimizationEvent: plan.plan_data?.optimization_event,
      learningStatus: plan.plan_data?._learningStatus,
    });

    if (!triggered) continue;

    await adminClient.from("plan_checkpoints").insert({
      plan_id: plan.id,
      campaign_id: plan.campaign_id,
      user_id: userId,
      checkpoint_day: daysSinceLaunch,
      checkpoint_type: "contingency_alert",
      checkpoint_date: now.toISOString(),
      projected_metrics: predictions,
      actual_metrics: allActual,
      variance: null,
      assessment: triggered.severity,
      recommendation: triggered.recommendation,
      reasoning: {
        trigger: c.trigger,
        action: c.action,
        detail: triggered.detail,
        metrics_snapshot: {
          recent_cpa_cents: recentCpa,
          target_cpa_cents: targetCpaCents,
          total_conversions: allActual.conversions,
          avg_frequency: Math.round(avgFrequency * 100) / 100,
          avg_ctr: Math.round(avgCtr * 10000) / 10000,
          days_since_launch: daysSinceLaunch,
        },
      },
      status: "complete",
    });

    await createCheckpointNotification(adminClient, userId, plan.campaign_id, {
      day: daysSinceLaunch,
      type: "contingency_alert",
      description: c.description,
    }, { verdict: triggered.severity }, { text: triggered.recommendation });
  }
}

// ── Contingency trigger checks ──

function checkContingencyTrigger(trigger, ctx) {
  switch (trigger) {
    case "cpa_above_150pct": {
      if (!ctx.recentCpa || !ctx.targetCpaCents || ctx.targetCpaCents === 0) return null;
      const ratio = ctx.recentCpa / ctx.targetCpaCents;
      if (ratio < 1.5) return null;
      return {
        severity: "underperforming",
        recommendation: `CPA is ${Math.round(ratio * 100)}% of target over the last 3 days ($${(ctx.recentCpa / 100).toFixed(2)} actual vs $${(ctx.targetCpaCents / 100).toFixed(2)} target). Review audience targeting, creative quality, and landing page.`,
        detail: `3-day trailing CPA ${Math.round(ratio * 100)}% of target`,
      };
    }

    case "zero_conversions_day5": {
      if (ctx.daysSinceLaunch < 5) return null;
      if (ctx.totalConversionsAllTime > 0) return null;
      return {
        severity: "underperforming",
        recommendation: `No conversions after ${ctx.daysSinceLaunch} days. Check: (1) pixel is firing on conversion page, (2) landing page loads correctly, (3) offer is compelling. Consider pausing to investigate.`,
        detail: `Zero conversions after ${ctx.daysSinceLaunch} days`,
      };
    }

    case "learning_exit": {
      if (ctx.learningStatus !== "SUCCESS" && ctx.learningStatus !== "ACTIVE") return null;
      // Only fire once — check if learning was previously LEARNING/LEARNING_LIMITED
      // This fires when the status transitions to a non-learning state
      // The cron already syncs _learningStatus; we check for the exit signal
      if (ctx.learningStatus === "LEARNING" || ctx.learningStatus === "LEARNING_LIMITED") return null;
      return {
        severity: "outperforming",
        recommendation: `Campaign exited learning phase. Performance data is now reliable. Consider scaling budget 20-30% if CPA/ROAS are within target.`,
        detail: "Learning phase complete",
      };
    }

    case "creative_fatigue": {
      if (ctx.avgFrequency < 3) return null;
      return {
        severity: "watch",
        recommendation: `Ad frequency is ${ctx.avgFrequency.toFixed(1)} over the last 3 days (threshold: 3.0). Your audience is seeing ads too often. Refresh creative or expand targeting.`,
        detail: `Frequency ${ctx.avgFrequency.toFixed(1)} exceeds 3.0 threshold`,
      };
    }

    case "atc_no_purchase_day10": {
      if (ctx.daysSinceLaunch < 10) return null;
      if (ctx.optimizationEvent !== "ADD_TO_CART") return null;
      // Can't easily check ATC vs purchase without funnel data; use conversions as proxy
      if (ctx.totalConversionsAllTime > 0) return null;
      return {
        severity: "watch",
        recommendation: `Optimizing for add-to-cart but no purchases after ${ctx.daysSinceLaunch} days. Check: (1) checkout flow works, (2) shipping costs aren't surprising customers, (3) payment methods are available.`,
        detail: `ATC optimization, zero purchases after ${ctx.daysSinceLaunch} days`,
      };
    }

    default:
      return null;
  }
}

// ── Metric aggregation ──

export async function aggregateActualMetrics(adminClient, userId, campaignId, sinceDateStr) {
  const { data: rows } = await adminClient
    .from("campaign_metrics_daily")
    .select("spend_cents, impressions, clicks, conversions, conversion_value_cents, cpm_cents, ctr, roas")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", sinceDateStr);

  if (!rows || rows.length === 0) {
    return {
      spend_cents: 0, impressions: 0, clicks: 0, conversions: 0,
      conversion_value_cents: 0, cpa_cents: 0, roas: 0, ctr_pct: 0, cpm_cents: 0,
      days_with_data: 0,
    };
  }

  const totals = rows.reduce(
    (acc, r) => ({
      spend_cents: acc.spend_cents + (r.spend_cents || 0),
      impressions: acc.impressions + (r.impressions || 0),
      clicks: acc.clicks + (r.clicks || 0),
      conversions: acc.conversions + (r.conversions || 0),
      conversion_value_cents: acc.conversion_value_cents + (r.conversion_value_cents || 0),
    }),
    { spend_cents: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value_cents: 0 },
  );

  return {
    ...totals,
    cpa_cents: totals.conversions > 0 ? Math.round(totals.spend_cents / totals.conversions) : 0,
    roas: totals.spend_cents > 0
      ? Math.round((totals.conversion_value_cents / totals.spend_cents) * 100) / 100
      : 0,
    ctr_pct: totals.impressions > 0
      ? Math.round((totals.clicks / totals.impressions) * 10000) / 100
      : 0,
    cpm_cents: totals.impressions > 0
      ? Math.round((totals.spend_cents / totals.impressions) * 1000)
      : 0,
    days_with_data: rows.length,
  };
}

// ── Variance computation ──

function computeVariance(projected, actual, planData) {
  const v = {};

  // CPA: lower is better, so positive variance = worse
  if (projected.breakEvenCpaCents && actual.cpa_cents) {
    const target = projected.breakEvenCpaCents;
    v.cpa_pct = Math.round(((actual.cpa_cents - target) / target) * 100);
  }

  // Phase 4C: variance vs the historical-blend expected CPA.
  // This is "regression vs your norm" — separate from "exceeds break-even."
  // Surfaced even when break-even variance is green so honest regressions
  // don't hide behind a loose ceiling.
  if (planData?.expected_cpa_cents && actual.cpa_cents) {
    const expected = planData.expected_cpa_cents;
    v.expected_cpa_pct = Math.round(((actual.cpa_cents - expected) / expected) * 100);
  }

  // ROAS: higher is better, so negative variance = worse
  if (projected.projectedRoas && actual.roas) {
    v.roas_pct = Math.round(((actual.roas - projected.projectedRoas) / projected.projectedRoas) * 100);
  }

  // Conversions: higher is better
  if (projected.projectedConversions && actual.conversions !== undefined) {
    v.conversions_pct = Math.round(
      ((actual.conversions - projected.projectedConversions) / projected.projectedConversions) * 100,
    );
  }

  // CTR: higher is better (compare against projected or benchmark)
  // No direct CTR projection in predictions, skip for now

  // Spend pacing: actual spend vs expected spend
  if (projected.totalSpendCents && actual.spend_cents !== undefined) {
    v.spend_pacing_pct = Math.round(((actual.spend_cents - projected.totalSpendCents) / projected.totalSpendCents) * 100);
  }

  return v;
}

// ── Assessment ──

function assessPerformance(variance, checkpointType, ageMultiplier, actual) {
  // For launch_health, focus on delivery signals not conversion metrics
  if (checkpointType === "launch_health") {
    return assessLaunchHealth(actual);
  }

  const scaledOnTrack = THRESHOLDS.on_track * ageMultiplier;
  const scaledWatch = THRESHOLDS.watch * ageMultiplier;

  // Primary metric: CPA for conversion campaigns, ROAS as secondary
  const cpaPct = variance.cpa_pct;
  const roasPct = variance.roas_pct;

  // Phase 4C: "regression vs your norm" — surfaced when the campaign is running
  // materially worse than the user's historical performance on this product.
  // 20% threshold is distinct from the break-even thresholds (40% on_track,
  // 80% watch) because the user's own norm is a tighter goalpost than break-even.
  const expectedCpaPct = variance.expected_cpa_pct;
  let regressionNote = null;
  if (typeof expectedCpaPct === "number" && expectedCpaPct > 20) {
    regressionNote = `CPA is ${expectedCpaPct}% above your historical norm for this product`;
  }

  // Use CPA as primary signal (most campaigns optimize for cost)
  const primary = cpaPct !== undefined ? cpaPct : (roasPct !== undefined ? -roasPct : null);

  const attachNote = (result) => regressionNote ? { ...result, regression_note: regressionNote } : result;

  if (primary === null) {
    // No conversion data yet — assess on delivery signals
    if (actual.impressions === 0) {
      return attachNote({ verdict: "underperforming", reason: "no_delivery", detail: "Campaign has zero impressions" });
    }
    if (actual.clicks === 0 && actual.impressions > 100) {
      return attachNote({ verdict: "watch", reason: "no_clicks", detail: `${actual.impressions} impressions but zero clicks` });
    }
    return attachNote({ verdict: "on_track", reason: "early_delivery", detail: "Delivering impressions, awaiting conversions" });
  }

  // Outperforming: CPA significantly below target (negative primary)
  if (primary < THRESHOLDS.outperforming) {
    return attachNote({ verdict: "outperforming", reason: "below_target", detail: `Primary metric ${primary}% vs target (better than projected)` });
  }

  if (Math.abs(primary) <= scaledOnTrack) {
    return attachNote({ verdict: "on_track", reason: "within_tolerance", detail: `Primary metric ${primary}% vs target (within ${Math.round(scaledOnTrack)}% tolerance)` });
  }

  if (primary <= scaledWatch) {
    return attachNote({ verdict: "watch", reason: "above_tolerance", detail: `Primary metric ${primary}% above target (watch zone: ${Math.round(scaledOnTrack)}-${Math.round(scaledWatch)}%)` });
  }

  return attachNote({ verdict: "underperforming", reason: "significantly_above_target", detail: `Primary metric ${primary}% above target (threshold: ${Math.round(scaledWatch)}%)` });
}

function assessLaunchHealth(actual) {
  if (actual.impressions === 0) {
    return {
      verdict: "underperforming",
      reason: "no_delivery",
      detail: "Campaign has zero impressions after launch. Check ad account status, payment method, and ad review status.",
    };
  }

  if (actual.spend_cents === 0) {
    return {
      verdict: "underperforming",
      reason: "no_spend",
      detail: "Impressions flowing but zero spend recorded. May be a reporting lag — recheck in 24 hours.",
    };
  }

  // CPM sanity check: $1-$80 CPM range is normal for Meta
  if (actual.cpm_cents > 8000) {
    return {
      verdict: "watch",
      reason: "high_cpm",
      detail: `CPM is $${(actual.cpm_cents / 100).toFixed(2)} — unusually high. Audience may be too narrow or competitive.`,
    };
  }

  return {
    verdict: "on_track",
    reason: "healthy_launch",
    detail: `Campaign delivering: ${actual.impressions} impressions, $${(actual.spend_cents / 100).toFixed(2)} spent, $${(actual.cpm_cents / 100).toFixed(2)} CPM.`,
  };
}

// ── Recommendations ──

function buildRecommendation(checkpointType, assessment, variance, actual, projected) {
  const verdict = assessment.verdict;

  // Type-specific recommendations
  switch (checkpointType) {
    case "launch_health":
      if (verdict === "on_track") {
        return { text: "Campaign launched successfully. Delivery and costs look normal. Next check at day 3.", actions: [] };
      }
      if (verdict === "underperforming") {
        return {
          text: assessment.detail,
          actions: ["check_ad_account", "check_payment", "check_ad_review"],
        };
      }
      return { text: assessment.detail, actions: ["monitor"] };

    case "early_signal":
      if (verdict === "on_track" || verdict === "outperforming") {
        return { text: `Early signals look healthy. ${actual.clicks} clicks from ${actual.impressions} impressions. Waiting for conversion data to stabilize.`, actions: [] };
      }
      if (verdict === "underperforming" && actual.impressions === 0) {
        return { text: "Campaign still not delivering after 3 days. Investigate immediately.", actions: ["pause_investigate"] };
      }
      return { text: `Early metrics are mixed. ${assessment.detail}. Still early — will have a clearer picture at day 7.`, actions: ["monitor"] };

    case "learning_review": {
      const cpaStr = actual.cpa_cents > 0 ? `$${(actual.cpa_cents / 100).toFixed(2)}` : "N/A";
      const roasStr = actual.roas > 0 ? `${actual.roas}x` : "N/A";
      if (verdict === "on_track") {
        return { text: `First week performance: CPA ${cpaStr}, ROAS ${roasStr}. Learning phase progressing. Hold steady.`, actions: [] };
      }
      if (verdict === "outperforming") {
        return { text: `Strong first week: CPA ${cpaStr}, ROAS ${roasStr} — beating projections. Consider scaling at day 14 if this holds.`, actions: ["consider_scale"] };
      }
      if (verdict === "watch") {
        return { text: `First week mixed: CPA ${cpaStr}, ROAS ${roasStr}. ${assessment.detail}. Still in learning — don't make changes yet. Reassess at day 14.`, actions: ["monitor"] };
      }
      return { text: `First week concerning: CPA ${cpaStr}, ROAS ${roasStr}. ${assessment.detail}. Review targeting and creative. If no improvement by day 14, consider pausing.`, actions: ["review_targeting", "review_creative"] };
    }

    case "audience_comparison":
      return { text: `Audience comparison checkpoint. Review per-ad-set performance to identify which audience segments are performing best.`, actions: ["compare_ad_sets"] };

    case "strategy_decision": {
      const cpaStr = actual.cpa_cents > 0 ? `$${(actual.cpa_cents / 100).toFixed(2)}` : "N/A";
      const roasStr = actual.roas > 0 ? `${actual.roas}x` : "N/A";
      if (verdict === "outperforming") {
        return { text: `Two weeks in: CPA ${cpaStr}, ROAS ${roasStr}. Outperforming projections. Scale budget 20-30% and test new creative angles.`, actions: ["scale_budget", "expand_creative"] };
      }
      if (verdict === "on_track") {
        return { text: `Two weeks in: CPA ${cpaStr}, ROAS ${roasStr}. On track with projections. Continue and reassess at next checkpoint.`, actions: [] };
      }
      if (verdict === "watch") {
        return { text: `Two weeks in: CPA ${cpaStr}, ROAS ${roasStr}. Below projections but not critical. Refresh underperforming creatives and tighten targeting.`, actions: ["refresh_creative", "tighten_targeting"] };
      }
      return { text: `Two weeks in: CPA ${cpaStr}, ROAS ${roasStr}. Significantly underperforming. Recommend pausing, reviewing strategy, and relaunching with adjusted creative and targeting.`, actions: ["pause_campaign", "review_strategy"] };
    }

    case "mid_flight_review": {
      if (verdict === "on_track" || verdict === "outperforming") {
        return { text: `Mid-flight review: campaign performing well. Check creative frequency and refresh if needed.`, actions: [] };
      }
      return { text: `Mid-flight review: ${assessment.detail}. Consider creative refresh and audience expansion.`, actions: ["refresh_creative", "expand_audience"] };
    }

    case "wrap_up": {
      const cpaStr = actual.cpa_cents > 0 ? `$${(actual.cpa_cents / 100).toFixed(2)}` : "N/A";
      const roasStr = actual.roas > 0 ? `${actual.roas}x` : "N/A";
      const spentStr = `$${(actual.spend_cents / 100).toFixed(2)}`;
      return {
        text: `Campaign wrap-up: ${actual.conversions} conversions, ${spentStr} spent, CPA ${cpaStr}, ROAS ${roasStr}. ${verdict === "on_track" || verdict === "outperforming" ? "Met or exceeded projections." : "Below projections."} Learnings captured for next campaign.`,
        actions: [],
      };
    }

    default:
      return { text: assessment.detail, actions: [] };
  }
}

// ── Notifications ──

async function createCheckpointNotification(adminClient, userId, campaignId, checkpoint, assessment, recommendation) {
  const verdictLabels = {
    on_track: "On Track",
    watch: "Needs Attention",
    underperforming: "Underperforming",
    outperforming: "Outperforming",
  };

  const typeLabels = {
    launch_health: "Launch Health",
    early_signal: "Early Signal",
    learning_review: "Week 1 Review",
    audience_comparison: "Audience Comparison",
    strategy_decision: "Strategy Decision",
    mid_flight_review: "Mid-Flight Review",
    wrap_up: "Campaign Wrap-Up",
    contingency_alert: "Alert",
  };

  const title = `Day ${checkpoint.day}: ${typeLabels[checkpoint.type] || checkpoint.type} — ${verdictLabels[assessment.verdict] || assessment.verdict}`;

  // Deduplicate: check existing unread
  const { data: existing } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("title", title)
    .eq("is_read", false)
    .limit(1);

  if (existing && existing.length > 0) return;

  await adminClient.from("notifications").insert({
    user_id: userId,
    campaign_id: campaignId,
    title,
    body: recommendation.text,
    type: "checkpoint",
  });

  maybeSendAlert(adminClient, userId, "performance_alerts", {
    title,
    body: recommendation.text,
  });
}

// ── Phase 4I.2: scheduled-resume watcher ──────────────────────────
//
// When the user paused a campaign with a duration ("pause for 10 days"), we
// stored resume_at on the campaigns row. Once the schedule elapses, fire a
// notification so the user remembers and can resume with one tap.
//
// Resume happens only after the user approves the pre-rendered ApprovalCard
// in the notification-opened chat. This watcher just surfaces the reminder;
// it never mutates Meta directly.
export async function evaluateScheduledResumes(adminClient, userId) {
  const nowIso = new Date().toISOString();

  const { data: rows, error } = await adminClient
    .from("campaigns")
    .select("id, name, meta_campaign_id, resume_at, resume_reason")
    .eq("user_id", userId)
    .eq("status", "paused")
    .not("resume_at", "is", null)
    .lte("resume_at", nowIso);

  if (error) {
    console.error("[evaluateScheduledResumes]", error.message);
    return;
  }
  if (!rows || rows.length === 0) return;

  for (const row of rows) {
    if (!row.meta_campaign_id) continue; // can't act on a campaign that never made it to Meta

    const title = `${row.name || "Campaign"} is ready to resume`;
    const body = row.resume_reason
      ? `You scheduled a resume for today when you paused this campaign. Original note: "${row.resume_reason}"`
      : "You scheduled a resume for today when you paused this campaign.";

    const notifResult = await renewOrCreateNotification(adminClient, {
      userId,
      campaignId: row.meta_campaign_id,
      conversationId: null,
      actionType: "resume",
      entityType: "campaign",
      entityId: row.meta_campaign_id,
      title,
      body,
    });

    if (notifResult.shouldEmail) {
      maybeSendAlert(adminClient, userId, "performance_alerts", { title, body });
    }
  }
}

// ── Phase 4E: revert watcher ───────────────────────────────────────

/**
 * Check each unreverted scaling_history entry in the [24h, 72h] post-scale window.
 * If CPA has risen ≥ 15% from the baseline, fire a revert recommendation
 * (notification + email gated by user snooze + unread-dedup rules).
 *
 * Entries outside the window are left alone:
 *   - < 24h: Meta's budget acceleration burn-in inflates CPA — skip
 *   - > 72h: monitor window closed; revert is no longer meaningful
 */
async function evaluateRevertConditions(adminClient, userId, plan) {
  const scalingHistory = Array.isArray(plan.plan_data?.scaling_history) ? plan.plan_data.scaling_history : [];
  if (scalingHistory.length === 0) return;

  const revertRules = getRevertRules();
  const now = Date.now();
  const graceMs = revertRules.budgetAccelerationGracePeriod * 3600 * 1000;
  const outerMs = (revertRules.monitorHours + revertRules.budgetAccelerationGracePeriod) * 3600 * 1000;

  for (let idx = 0; idx < scalingHistory.length; idx++) {
    const entry = scalingHistory[idx];
    if (!entry || entry.reverted_at) continue;
    const scaledAtMs = Date.parse(entry.scaled_at);
    if (!Number.isFinite(scaledAtMs)) continue;
    const sinceScaleMs = now - scaledAtMs;
    if (sinceScaleMs < graceMs || sinceScaleMs > outerMs) continue;

    // Pull post-grace metrics for this entity
    const graceEndDate = new Date(scaledAtMs + graceMs).toISOString().split("T")[0];
    const today = new Date().toISOString().split("T")[0];
    const { data: rows } = await adminClient
      .from("campaign_metrics_daily")
      .select("spend_cents, conversions, effective_status")
      .eq("user_id", userId)
      .eq("entity_type", entry.entity_type)
      .eq("entity_id", entry.entity_id)
      .gte("date", graceEndDate)
      .lte("date", today);

    if (!rows || rows.length === 0) continue;

    // Skip when entity re-entered learning — comparison is meaningless
    const inLearning = rows.some((r) =>
      r.effective_status && ["LEARNING", "LEARNING_LIMITED"].includes(String(r.effective_status).toUpperCase())
    );
    if (inLearning) continue;

    const totals = rows.reduce((a, r) => ({
      spend: a.spend + (r.spend_cents || 0),
      conv: a.conv + (r.conversions || 0),
    }), { spend: 0, conv: 0 });
    if (totals.conv === 0) continue;

    const currentCpa = Math.round(totals.spend / totals.conv);
    const baseline = entry.baseline_cpa_cents;
    if (!baseline || baseline <= 0) continue;

    const risePct = ((currentCpa - baseline) / baseline) * 100;
    if (risePct < revertRules.cpaRiseThresholdPct) continue;

    // Resolve parent campaign id for notifications.campaign_id (text)
    const parentCampaignId = entry.entity_type === "campaign"
      ? entry.entity_id
      : await resolveParentCampaignId(adminClient, userId, entry.entity_type, entry.entity_id);

    const notifResult = await renewOrCreateNotification(adminClient, {
      userId,
      campaignId: parentCampaignId,
      conversationId: null,
      actionType: "revert",
      entityType: entry.entity_type,
      entityId: entry.entity_id,
      title: `${plan.plan_data?.campaign_name || "Campaign"}: CPA rose ${Math.round(risePct)}% after scale`,
      body: `Baseline $${(baseline / 100).toFixed(2)}, current $${(currentCpa / 100).toFixed(2)}. Blot recommends reverting to the pre-scale budget.`,
    });

    if (notifResult.shouldEmail) {
      maybeSendAlert(adminClient, userId, "performance_alerts", {
        title: `Revert recommended: CPA rose ${Math.round(risePct)}%`,
        body: `Baseline $${(baseline / 100).toFixed(2)}, current $${(currentCpa / 100).toFixed(2)}. Blot recommends reverting to the pre-scale budget.`,
      });
    }
  }
}

// ── Phase 4E: proactive scale surface ──────────────────────────────

/**
 * When every scale-gate condition is met (learning exited, ROAS >= 1.5x break-even
 * for 3+ consecutive days, frequency below fatigue, no recent scale), surface a
 * scale-opportunity notification. Replaces the old simple `scale_opportunity`
 * diagnosis rule with the full `evaluateScaleReadiness()` gate.
 *
 * Scoped to CBO campaigns (budget at campaign level) for now. ABO ad-set-level
 * scaling is deferred to a follow-up — logic shape is identical, just loops
 * over ad_sets instead of the single campaign entry.
 */
async function evaluateProactiveScale(adminClient, userId, plan) {
  const campaigns = plan.plan_data?.campaigns || [];
  if (campaigns.length === 0) return;

  const targetRoas = plan.plan_data?.success_metrics?.target_roas;
  const breakEvenRoas = targetRoas && targetRoas > 0 ? targetRoas : null;
  if (!breakEvenRoas) return; // can't evaluate scale readiness without a target

  const scaleGate = getScaleThresholds();
  const scalingHistory = Array.isArray(plan.plan_data?.scaling_history) ? plan.plan_data.scaling_history : [];

  for (const cEntry of campaigns) {
    const metaCampaignId = cEntry?.meta_campaign_id;
    if (!metaCampaignId) continue;
    if (cEntry.budget_level !== "campaign") continue; // ABO scale-at-ad-set deferred

    const sevenDaysAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString().split("T")[0];
    const { data: rows } = await adminClient
      .from("campaign_metrics_daily")
      .select("date, roas, spend_cents, conversions, frequency, effective_status")
      .eq("user_id", userId)
      .eq("entity_type", "campaign")
      .eq("entity_id", metaCampaignId)
      .gte("date", sevenDaysAgo)
      .order("date", { ascending: false });

    if (!rows || rows.length === 0) continue;

    const inLearning = rows.some((r) =>
      r.effective_status && ["LEARNING", "LEARNING_LIMITED"].includes(String(r.effective_status).toUpperCase())
    );
    if (inLearning) {
      await recordRestraint(adminClient, plan.id, {
        trigger: "scale_blocked",
        gate: "learning_phase",
        reason: "Holding scale — campaign is back in learning. Editing now resets the optimization signal.",
      });
      continue;
    }

    const requiredRoas = breakEvenRoas * scaleGate.minRoasMultiplier;
    let consecutiveDaysAbove = 0;
    for (const r of rows) {
      if ((r.roas || 0) >= requiredRoas) consecutiveDaysAbove++;
      else break;
    }
    if (consecutiveDaysAbove < scaleGate.minConsecutiveDays) {
      await recordRestraint(adminClient, plan.id, {
        trigger: "scale_blocked",
        gate: "consecutive_roas_threshold",
        reason: `Holding scale — ROAS hasn't held above ${requiredRoas.toFixed(2)}x for ${scaleGate.minConsecutiveDays} consecutive days yet.`,
        snapshot: { recent_roas: rows[0]?.roas, consecutive_days_above: consecutiveDaysAbove, required_days: scaleGate.minConsecutiveDays },
      });
      continue;
    }

    const recentRoas = rows[0]?.roas || 0;
    const avgFrequency = rows.reduce((s, r) => s + (r.frequency || 0), 0) / rows.length;

    const lastEntry = scalingHistory
      .filter((s) => s && s.entity_id === metaCampaignId && !s.reverted_at)
      .sort((a, b) => Date.parse(b.scaled_at || 0) - Date.parse(a.scaled_at || 0))[0];

    const verdict = evaluateScaleReadiness({
      roas: recentRoas,
      breakEvenRoas,
      consecutiveDaysAbove,
      learningExited: true,
      frequency: avgFrequency,
      frequencyThreshold: 3.0,
      hasDeliveryIssues: false,
      lastScaledAt: lastEntry?.scaled_at || null,
    });

    if (!verdict.canScale) continue;

    const notifResult = await renewOrCreateNotification(adminClient, {
      userId,
      campaignId: metaCampaignId,
      conversationId: null,
      actionType: "scale",
      entityType: "campaign",
      entityId: metaCampaignId,
      title: `${plan.plan_data?.campaign_name || "Campaign"}: Ready to scale`,
      body: `ROAS ${recentRoas.toFixed(2)}x held for ${consecutiveDaysAbove} days. Blot recommends increasing budget.`,
    });

    if (notifResult.shouldEmail) {
      maybeSendAlert(adminClient, userId, "performance_alerts", {
        title: `Scale opportunity: ROAS ${recentRoas.toFixed(2)}x`,
        body: `ROAS held for ${consecutiveDaysAbove} days at ${recentRoas.toFixed(2)}x. Blot recommends increasing budget.`,
      });
    }
  }
}

async function resolveParentCampaignId(adminClient, userId, entityType, entityId) {
  const { data: metricRow } = await adminClient
    .from("campaign_metrics_daily")
    .select("campaign_id")
    .eq("user_id", userId)
    .eq("entity_type", entityType)
    .eq("entity_id", entityId)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return metricRow?.campaign_id || null;
}

// ── Exports for testing ──

export const _testExports = {
  getAgeMultiplier,
  minHoursForDay,
  computeVariance,
  assessPerformance,
  assessLaunchHealth,
  checkContingencyTrigger,
  buildRecommendation,
  evaluateRevertConditions,
  evaluateProactiveScale,
  THRESHOLDS,
  AGE_MULTIPLIERS,
};
