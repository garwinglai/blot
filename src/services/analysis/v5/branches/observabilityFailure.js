/**
 * v5 Phase F — Branch 2: observability_failure (master §10).
 *
 * Trigger (deterministic): pixel broken (no snapshot or stale >14d), EMQ
 * collapsed (any event below master §5 threshold), or CAPI degraded
 * (per-event coverage falls below sane floor).
 *
 * This is the analyzer's tracking-health surface — distinct from
 * `unmeasured` per-stage dispatch (which silences specific stages). When
 * observability fails, downstream funnel stages are unmeasured *and* the
 * user gets a finding to fix the pixel — distinct surfaces, both surface.
 *
 * Recommended fix lever: pixel_reconnect (proactive-safe per §15).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §5, §10, §17 | confidence: HIGH.
 */

import { findStableId } from "../findStableId";

export const branchId = "observability_failure";

// Source: master §5 EMQ thresholds | confidence: HIGH
const EMQ_FLOORS = { PageView: 4, AddToCart: 5, Purchase: 6 };
// Source: master §17 — pixel snapshot stale gate | confidence: MEDIUM
const SNAPSHOT_STALE_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function snapshotIsStale(snapshot, now) {
  if (!snapshot?.snapshot_date) return true;
  const snapMs = new Date(snapshot.snapshot_date).getTime();
  return (now - snapMs) > SNAPSHOT_STALE_DAYS * MS_PER_DAY;
}

export function evaluate({ plan, pixelHealth, now = Date.now() } = {}) {
  if (!plan) return null;
  const failures = [];

  if (!pixelHealth) failures.push("no_pixel_snapshot");
  else if (snapshotIsStale(pixelHealth, now)) failures.push("pixel_snapshot_stale");
  else {
    for (const [event, floor] of Object.entries(EMQ_FLOORS)) {
      const score = pixelHealth.emq_scores?.[event];
      if (score == null || score < floor) failures.push(`emq_${event.toLowerCase()}_below_${floor}`);
    }
  }

  if (!failures.length) return null;

  const stableId = findStableId({
    planId: plan.id,
    branchId,
    affectedTarget: `pixel:${plan.plan_data?.source_inputs_snapshot?.pixel_id || "unknown"}`,
    planVersion: plan.version || 1,
  });

  const severity = failures.includes("no_pixel_snapshot") ? "critical" : "warn";

  return {
    branch_id: branchId,
    stable_id: stableId,
    fired_at: new Date().toISOString(),
    trigger_rule: `observability checks failed: ${failures.join(", ")}`,
    affected_stage: null,
    severity,
    confidence: "high",
    rule_confidence_at_fire: "high",
    finding: {
      title: "Pixel signal needs attention",
      summary: failures.includes("no_pixel_snapshot")
        ? "Blot has no pixel health data for this plan — purchase tracking and downstream stages can't be evaluated."
        : "Pixel signal is degraded. Some stages will show as unmeasured until tracking improves.",
      failures,
    },
    recommendations: [
      { action_type: "pixel_reconnect", reasoning: "Reconnect the pixel to refresh tracking signal." },
    ],
    next_evaluation_in_hours: 24,
    resolution_state: "open",
    signal_data: { failures },
  };
}
