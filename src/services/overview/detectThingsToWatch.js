/**
 * Things-to-Watch detector — forward-looking slope projection.
 *
 * Looks at the last 7–14 days of campaign metrics, computes a per-day
 * trend slope via simple linear regression, and flags any metric whose
 * slope projects to crossing a meaningful threshold within ~5 days.
 *
 * Suppressed during Meta learning phase: noise dominates signal in the
 * first 50 conversion events and surfacing trend warnings would be
 * crying-wolf — Blot's restraint principle (CLAUDE.md).
 *
 * Output shape mirrors detectSinceLastChecked so the synthesis layer
 * renders both with the same structure.
 */

import { FATIGUE_THRESHOLDS } from "@/playbooks/creativeFatiguePlaybook";

const PROJECTION_DAYS = 5;
const MIN_DATA_POINTS = 4;
const LOOKBACK_DAYS = 14;

export async function detectThingsToWatch({ supabase, userId, campaignId, learningStatus }) {
  // Restraint: don't surface forward-looking warnings during learning.
  // The optimization signal isn't reliable yet.
  if (learningStatus === "LEARNING" || learningStatus === "LEARNING_LIMITED") {
    return [];
  }

  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400 * 1000)
    .toISOString().split("T")[0];

  const { data: rows } = await supabase
    .from("campaign_metrics_daily")
    .select("date, frequency, ctr, cpm_cents, roas, impressions, conversions")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("entity_type", "campaign")
    .gte("date", since)
    .order("date", { ascending: true });

  if (!rows || rows.length < MIN_DATA_POINTS) return [];

  const findings = [];

  // Frequency creep — projects to fatigue threshold
  const freqProjection = projectToThreshold(
    rows.map((r, i) => ({ x: i, y: r.frequency || 0 })),
    FATIGUE_THRESHOLDS.FREQ_PROSPECTING,
    "rising",
  );
  if (freqProjection?.daysToBreach != null && freqProjection.daysToBreach <= PROJECTION_DAYS) {
    findings.push({
      key: "frequency_trending_up",
      label: "Frequency",
      severity: "watch",
      slope_per_day: freqProjection.slope,
      current_value: freqProjection.currentValue,
      threshold_value: FATIGUE_THRESHOLDS.FREQ_PROSPECTING,
      days_to_breach: freqProjection.daysToBreach,
      threshold_label: `projects to fatigue (${FATIGUE_THRESHOLDS.FREQ_PROSPECTING}×) in ~${freqProjection.daysToBreach} days`,
    });
  }

  // CPM creep — flag any monotone climb of >1% per day over 5+ days, even
  // without an absolute threshold (the threshold is "the user's own norm" —
  // we don't have rolling baselines yet, so we use slope strength as proxy)
  const cpmTrend = computeSlope(rows.map((r, i) => ({ x: i, y: r.cpm_cents || 0 })));
  if (cpmTrend && cpmTrend.slope > 0 && cpmTrend.relativeSlopePerDay > 0.01) {
    const projectedPct = Math.round(cpmTrend.relativeSlopePerDay * PROJECTION_DAYS * 100);
    findings.push({
      key: "cpm_climbing",
      label: "CPM",
      severity: projectedPct >= 15 ? "warning" : "watch",
      slope_per_day: cpmTrend.slope,
      current_value: cpmTrend.lastValue,
      threshold_label: `climbing ~${Math.round(cpmTrend.relativeSlopePerDay * 100)}%/day, ~+${projectedPct}% over next ${PROJECTION_DAYS} days`,
    });
  }

  // CTR decline — flag any monotone decline of >0.5% relative per day
  const ctrTrend = computeSlope(rows.map((r, i) => ({ x: i, y: r.ctr || 0 })));
  if (ctrTrend && ctrTrend.slope < 0 && Math.abs(ctrTrend.relativeSlopePerDay) > 0.005) {
    const projectedPct = Math.round(Math.abs(ctrTrend.relativeSlopePerDay) * PROJECTION_DAYS * 100);
    findings.push({
      key: "ctr_declining",
      label: "CTR",
      severity: projectedPct >= 15 ? "warning" : "watch",
      slope_per_day: ctrTrend.slope,
      current_value: ctrTrend.lastValue,
      threshold_label: `declining ~${Math.round(Math.abs(ctrTrend.relativeSlopePerDay) * 100)}%/day, ~−${projectedPct}% over next ${PROJECTION_DAYS} days`,
    });
  }

  // ROAS decline — only meaningful with conversion volume
  const conversionTotal = rows.reduce((s, r) => s + (r.conversions || 0), 0);
  if (conversionTotal >= 10) {
    const roasTrend = computeSlope(rows.map((r, i) => ({ x: i, y: r.roas || 0 })));
    if (roasTrend && roasTrend.slope < 0 && Math.abs(roasTrend.relativeSlopePerDay) > 0.01) {
      const projectedPct = Math.round(Math.abs(roasTrend.relativeSlopePerDay) * PROJECTION_DAYS * 100);
      findings.push({
        key: "roas_declining",
        label: "ROAS",
        severity: projectedPct >= 20 ? "warning" : "watch",
        slope_per_day: roasTrend.slope,
        current_value: roasTrend.lastValue,
        threshold_label: `slipping ~${Math.round(Math.abs(roasTrend.relativeSlopePerDay) * 100)}%/day`,
      });
    }
  }

  return findings;
}

/**
 * Simple linear regression: y = slope * x + intercept.
 * Returns null when input is insufficient or all-zero.
 */
function computeSlope(points) {
  const valid = points.filter((p) => Number.isFinite(p.y) && p.y !== 0);
  if (valid.length < MIN_DATA_POINTS) return null;

  const n = valid.length;
  const sumX = valid.reduce((s, p) => s + p.x, 0);
  const sumY = valid.reduce((s, p) => s + p.y, 0);
  const sumXY = valid.reduce((s, p) => s + p.x * p.y, 0);
  const sumXX = valid.reduce((s, p) => s + p.x * p.x, 0);

  const denom = n * sumXX - sumX * sumX;
  if (denom === 0) return null;

  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  const meanY = sumY / n;
  const lastValue = valid[valid.length - 1].y;

  return {
    slope,
    intercept,
    relativeSlopePerDay: meanY > 0 ? slope / meanY : 0,
    lastValue,
  };
}

/**
 * Project a linear trend forward and return how many days until it
 * crosses `threshold` in the given direction. Null if the trend won't
 * breach within a reasonable horizon.
 */
function projectToThreshold(points, threshold, direction) {
  const trend = computeSlope(points);
  if (!trend) return null;

  const { slope, lastValue } = trend;
  const distance = threshold - lastValue;

  // Wrong direction (e.g. trend rising but distance negative) → not breaching
  if (direction === "rising" && (slope <= 0 || distance < 0)) return null;
  if (direction === "falling" && (slope >= 0 || distance > 0)) return null;

  const daysToBreach = Math.ceil(distance / slope);
  if (daysToBreach < 0) return null;

  return { slope, currentValue: lastValue, daysToBreach };
}
