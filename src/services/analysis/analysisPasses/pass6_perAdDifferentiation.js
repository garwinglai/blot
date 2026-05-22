/**
 * Pass 6 — Per-ad differentiation (kill / scale signals).
 *
 * Walks the ad list and uses generated thresholds (from Phase 3) to
 * flag individual ads as kill / scale candidates:
 *   - fatigue_frequency exceeded     → kill_candidate
 *   - kill_spend_multiplier exceeded → kill_candidate
 *   - hook_failure_threshold below   → kill_candidate
 *   - scale_roas_floor exceeded      → scale_candidate
 *
 * Excludes ads that are:
 *   - already killed (effective_status DISABLED or recent ad_outcome)
 *   - too young (younger than time_floor_days from thresholds)
 *
 * One finding per qualifying ad. The LLM synthesis picks ONE
 * recommendation to surface (sequential triage per
 * [[continuous-monitoring-analyzer]]).
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass6_per_ad_differentiation";

const DEFAULT_TIME_FLOOR_DAYS = 7;

export async function pass6({ snapshot, thresholds }) {
  const ads = snapshot?.ads || [];
  if (ads.length === 0) {
    return makePassResult({ pass_name: PASS_NAME, status: "healthy" });
  }

  // Build a set of ad_ids that already have an active outcome (we've
  // already recommended a verdict on these — hysteresis).
  const recentlyVerdicted = new Set(
    (snapshot.recent_outcomes || [])
      .filter((o) => o.verdict === "killed" || o.verdict === "scaled")
      .map((o) => o.ad_id),
  );

  const timeFloor =
    thresholds?.time_floor_days?.mid ?? DEFAULT_TIME_FLOOR_DAYS;

  const fatigueMid = thresholds?.fatigue_frequency?.mid ?? null;
  const killSpendMultMid = thresholds?.kill_spend_multiplier?.mid ?? null;
  const hookFailureMid = thresholds?.hook_failure_threshold?.mid ?? null;
  const scaleRoasFloor = thresholds?.scale_roas_floor?.mid ?? null;

  const findings = [];

  for (const ad of ads) {
    if (recentlyVerdicted.has(ad.ad_id)) continue;
    if ((ad.days_in_window || 0) < timeFloor) continue;
    if ((ad.effective_status || "").toUpperCase() === "ADSET_PAUSED") continue;

    // ── Fatigue kill (frequency)
    if (fatigueMid != null && (ad.frequency || 0) >= fatigueMid) {
      findings.push({
        severity: "warning",
        detail: `Ad ${_short(ad.ad_id)}: frequency ${ad.frequency.toFixed(1)} ≥ fatigue threshold ${fatigueMid}.`,
        target_id: ad.ad_id,
        evidence: {
          trigger: "fatigue_frequency",
          frequency: ad.frequency,
          threshold: fatigueMid,
        },
      });
    }

    // ── Spend-without-conversion kill
    if (
      killSpendMultMid != null &&
      ad.conversions === 0 &&
      ad.spend_cents > 0 &&
      snapshot.campaign?.cpa_cents
    ) {
      const expectedCpa = snapshot.campaign.cpa_cents;
      const spendMultiplier = ad.spend_cents / Math.max(expectedCpa, 1);
      if (spendMultiplier >= killSpendMultMid) {
        findings.push({
          severity: "warning",
          detail: `Ad ${_short(ad.ad_id)}: $${(ad.spend_cents / 100).toFixed(0)} spend, 0 conversions — ${spendMultiplier.toFixed(1)}× expected CPA.`,
          target_id: ad.ad_id,
          evidence: {
            trigger: "kill_spend_multiplier",
            spend_cents: ad.spend_cents,
            spend_multiplier: spendMultiplier,
            threshold: killSpendMultMid,
          },
        });
      }
    }

    // ── Hook-rate failure (video ads only — skip when no video data)
    if (
      hookFailureMid != null &&
      ad.hook_rate != null &&
      ad.impressions > 1000 &&
      ad.hook_rate < hookFailureMid
    ) {
      findings.push({
        severity: "warning",
        detail: `Ad ${_short(ad.ad_id)}: hook rate ${(ad.hook_rate * 100).toFixed(1)}% < threshold ${(hookFailureMid * 100).toFixed(1)}%.`,
        target_id: ad.ad_id,
        evidence: {
          trigger: "hook_failure_threshold",
          hook_rate: ad.hook_rate,
          threshold: hookFailureMid,
        },
      });
    }

    // ── Scale candidate
    if (
      scaleRoasFloor != null &&
      ad.roas != null &&
      ad.roas >= scaleRoasFloor &&
      ad.conversions >= 5
    ) {
      findings.push({
        severity: "info",
        detail: `Ad ${_short(ad.ad_id)}: ROAS ${ad.roas.toFixed(2)} ≥ scale floor ${scaleRoasFloor} with ${ad.conversions} conversions — scale candidate.`,
        target_id: ad.ad_id,
        evidence: {
          trigger: "scale_roas_floor",
          roas: ad.roas,
          conversions: ad.conversions,
          threshold: scaleRoasFloor,
        },
      });
    }
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
    metric_paths: [
      "ads[].frequency",
      "ads[].spend_cents",
      "ads[].hook_rate",
      "ads[].roas",
      "ads[].conversions",
    ],
  });
}

function _short(id) {
  if (!id) return "?";
  return String(id).slice(0, 8);
}
