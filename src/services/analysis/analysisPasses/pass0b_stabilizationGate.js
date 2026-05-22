/**
 * Pass 0b — Stabilization gate.
 *
 * Meta's learning phase runs ~7 days at typical budgets. Acting on
 * metrics inside the learning window is reactive, not signal. This
 * pass halts downstream passes when the campaign hasn't stabilized
 * unless there's a critical reason to override (pass 0a's role).
 *
 * Threshold sourcing: `time_floor_days` from the threshold generator
 * (Phase 3) when available; falls back to 7 days otherwise. Each ad
 * also gets a per-ad floor check — ads younger than time_floor_days
 * are excluded from per-ad verdicts by pass 6.
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass0b_stabilization_gate";
const DEFAULT_TIME_FLOOR_DAYS = 7;

export async function pass0b({ snapshot, thresholds }) {
  if (!snapshot || snapshot.skipped) {
    return makePassResult({ pass_name: PASS_NAME, status: "halt", halt_downstream: true });
  }

  const timeFloor =
    thresholds?.time_floor_days?.mid ??
    thresholds?.time_floor_days?.low ??
    DEFAULT_TIME_FLOOR_DAYS;

  const daysRunning = snapshot.campaign?.days_running ?? 0;
  const findings = [];

  if (daysRunning < timeFloor) {
    findings.push({
      severity: "info",
      detail: `Campaign has run ${daysRunning}/${Math.round(timeFloor)} days. Stabilization window — no kill/scale verdicts until day ${Math.ceil(timeFloor)}.`,
      evidence: {
        days_running: daysRunning,
        time_floor_days: timeFloor,
      },
    });
    return makePassResult({
      pass_name: PASS_NAME,
      status: "halt",
      findings,
      halt_downstream: true,
      metric_paths: ["campaign.days_running"],
    });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: "healthy",
    findings: [
      {
        severity: "info",
        detail: `Past stabilization window (${daysRunning} days, floor=${Math.round(timeFloor)}). Per-ad verdicts allowed.`,
        evidence: { days_running: daysRunning, time_floor_days: timeFloor },
      },
    ],
    metric_paths: ["campaign.days_running"],
  });
}
