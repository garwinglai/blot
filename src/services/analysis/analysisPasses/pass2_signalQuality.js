/**
 * Pass 2 — Signal quality (pixel + CAPI).
 *
 * If Meta isn't receiving conversion events well, every downstream
 * optimization will misfire. This pass HALTS later passes when signal
 * quality is broken — funnel/per-ad/audience analysis on broken data
 * produces noise the user has to filter through later.
 *
 * Reads pixel_health_snapshots.emq_scores + capi_coverage (computed
 * weekly by sync-pixel-health cron).
 */

import { makePassResult } from "./passShape";

const PASS_NAME = "pass2_signal_quality";

// EMQ score scale is 0-10 (Meta's event match quality). Below 5 is poor.
const EMQ_FLOOR_GOOD = 6;
const EMQ_FLOOR_POOR = 4;

export async function pass2({ snapshot }) {
  const pixel = snapshot?.pixel_health;
  if (!pixel) {
    return makePassResult({
      pass_name: PASS_NAME,
      status: "flagged",
      findings: [
        {
          severity: "warning",
          detail:
            "No pixel health snapshot available. Signal-quality assessment skipped — downstream passes will assume nominal.",
        },
      ],
      halt_downstream: false,
      metric_paths: ["pixel_health"],
    });
  }

  const findings = [];
  let halt = false;

  // EMQ — average across events when emq_scores is an object map
  const emqValues = pixel.emq_scores ? _numericValues(pixel.emq_scores) : [];
  const emqAvg = emqValues.length > 0
    ? emqValues.reduce((s, v) => s + v, 0) / emqValues.length
    : null;
  if (emqAvg != null) {
    if (emqAvg < EMQ_FLOOR_POOR) {
      halt = true;
      findings.push({
        severity: "critical",
        detail: `Event Match Quality avg ${emqAvg.toFixed(1)} — poor. Optimization decisions on this signal are unreliable; resolve pixel/CAPI setup before deeper analysis.`,
        evidence: { emq_avg: emqAvg },
      });
    } else if (emqAvg < EMQ_FLOOR_GOOD) {
      findings.push({
        severity: "warning",
        detail: `Event Match Quality avg ${emqAvg.toFixed(1)} — below 6/10. Conversions may underreport; tighten CAPI or hashed-PII coverage.`,
        evidence: { emq_avg: emqAvg },
      });
    }
  }

  // CAPI coverage — expect ≥ 50% on Purchase to be useful (rough heuristic)
  const purchaseCoverage =
    pixel.capi_coverage?.Purchase ??
    pixel.capi_coverage?.purchase ??
    pixel.capi_coverage?.PURCHASE ??
    null;
  if (purchaseCoverage != null && purchaseCoverage < 0.3) {
    findings.push({
      severity: "warning",
      detail: `CAPI Purchase coverage ${Math.round(purchaseCoverage * 100)}%. Browser-only events are getting filtered by iOS — enable server-side CAPI to recover signal.`,
      evidence: { capi_purchase_coverage: purchaseCoverage },
    });
  }

  return makePassResult({
    pass_name: PASS_NAME,
    status: findings.length > 0 ? (halt ? "halt" : "flagged") : "healthy",
    findings,
    halt_downstream: halt,
    metric_paths: ["pixel_health.emq_scores", "pixel_health.capi_coverage"],
  });
}

function _numericValues(obj) {
  return Object.values(obj || {}).filter((v) => typeof v === "number" && Number.isFinite(v));
}
