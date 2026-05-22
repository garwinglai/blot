/**
 * Pass 8 — Action recommendation (deterministic priority signal).
 *
 * Doesn't pick THE recommendation — that's the LLM's job in Layer 2.
 * Instead, this pass scans the prior pass findings and surfaces the
 * "this is the obvious next move" hint when one exists:
 *
 *   - Critical pass-0a findings    → "resolve_critical"
 *   - Hard funnel waterfall break  → "fix_funnel_step"
 *   - Single high-severity per-ad  → "kill_ad" (concrete target_id)
 *   - Multiple scale candidates    → "scale_winner"
 *   - Audience spread ≥3x          → "consolidate_audience"
 *
 * The LLM still synthesizes the recommendation, but having a strong
 * deterministic hint reduces hallucination + improves confidence
 * calibration.
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass8_action_recommendation";

export async function pass8({ priorResults = [] }) {
  const findings = [];
  const byPass = Object.fromEntries(
    priorResults.map((r) => [r.pass_name, r]),
  );

  // ── Critical from 0a
  const critical = byPass.pass0a_critical_signals;
  if (critical?.findings?.some((f) => f.severity === "critical")) {
    findings.push({
      severity: "critical",
      detail: "Resolve account/critical issue first — downstream analysis suppressed.",
      evidence: { hint_type: "resolve_critical" },
    });
    return makePassResult({
      pass_name: PASS_NAME,
      status: "flagged",
      findings,
    });
  }

  // ── Per-ad kill (one ad with the strongest evidence)
  const perAd = byPass.pass6_per_ad_differentiation;
  if (perAd?.findings?.length > 0) {
    const killCandidates = perAd.findings.filter(
      (f) =>
        f.evidence?.trigger === "fatigue_frequency" ||
        f.evidence?.trigger === "kill_spend_multiplier" ||
        f.evidence?.trigger === "hook_failure_threshold",
    );
    const scaleCandidates = perAd.findings.filter(
      (f) => f.evidence?.trigger === "scale_roas_floor",
    );

    if (killCandidates.length > 0) {
      // Pick the kill candidate with the strongest signal. Heuristic:
      // spend_multiplier > frequency > hook_rate (most actionable order)
      const top = _pickStrongestKill(killCandidates);
      findings.push({
        severity: "warning",
        detail: `Suggest killing ad ${_short(top.target_id)} (${top.evidence?.trigger}).`,
        target_id: top.target_id,
        evidence: { hint_type: "kill_ad", trigger: top.evidence?.trigger },
      });
    }

    if (scaleCandidates.length >= 1) {
      findings.push({
        severity: "info",
        detail: scaleCandidates.length === 1
          ? `Scale candidate: ${_short(scaleCandidates[0].target_id)}.`
          : `${scaleCandidates.length} scale candidates ready.`,
        target_id: scaleCandidates[0].target_id,
        evidence: { hint_type: "scale_winner" },
      });
    }
  }

  // ── Audience consolidation
  const audience = byPass.pass7_audience_diagnosis;
  const spreadFinding = audience?.findings?.find(
    (f) => f.evidence?.spread && f.evidence.spread >= 3,
  );
  if (spreadFinding) {
    findings.push({
      severity: "watch",
      detail: "Consolidate budget to leading ad set — wide ROAS spread suggests audience-level winner.",
      evidence: {
        hint_type: "consolidate_audience",
        best_ad_set_id: spreadFinding.evidence?.best_ad_set_id,
      },
    });
  }

  // ── Funnel fix (when no per-ad hint fired)
  if (findings.length === 0) {
    const funnel = byPass.pass4_funnel_waterfall;
    if (funnel?._worst_leak) {
      findings.push({
        severity: "watch",
        detail: `Worst funnel step: ${funnel._worst_leak}. Diagnose root cause (pass 5) before changing structure.`,
        evidence: { hint_type: "fix_funnel_step", step: funnel._worst_leak },
      });
    }
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? "flagged" : "healthy",
    findings,
    halt_downstream: false,
  });
}

function _pickStrongestKill(killFindings) {
  const triggerOrder = {
    kill_spend_multiplier: 3,
    fatigue_frequency: 2,
    hook_failure_threshold: 1,
  };
  return [...killFindings].sort(
    (a, b) =>
      (triggerOrder[b.evidence?.trigger] || 0) -
      (triggerOrder[a.evidence?.trigger] || 0),
  )[0];
}

function _short(id) {
  if (!id) return "?";
  return String(id).slice(0, 8);
}
