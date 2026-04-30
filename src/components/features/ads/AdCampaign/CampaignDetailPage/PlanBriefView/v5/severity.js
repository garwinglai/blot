/**
 * Per-stage severity classifier.
 *
 * Returns one of: "ok" | "watch" | "warn" | "critical" | "info_above" |
 * "unmeasured". Pure function. Phase C ships the util but FunnelBandRow
 * always passes observed_pct: null, so every band currently resolves to
 * "unmeasured". Phase D-F wires real observed metrics into the call site.
 *
 * Source: master doc Section 20 (FunnelChart redesign — severity coloring).
 * Confidence: HIGH (research-backed thresholds locked in master doc).
 *
 * Threshold semantics — observed measured against band [low_pct, high_pct]:
 *   - requires_met false ............... unmeasured
 *   - observed_pct null/undefined ...... unmeasured
 *   - observed >= high_pct * 1.0 + grace info_above (1.0–1.3× high)
 *   - observed >= low_pct * 1.0 ........ ok (within band)
 *   - observed >= low_pct * 0.9 ........ watch (0.9–1.0× low)
 *   - observed >= low_pct * 0.7 ........ warn (0.7–0.9× low)
 *   - observed <  low_pct * 0.7 ........ critical (<0.7× low)
 */

// Source: master doc Section 20 | confidence: HIGH
const WATCH_MULT = 0.9;
// Source: master doc Section 20 | confidence: HIGH
const WARN_MULT = 0.7;
// Source: master doc Section 20 | confidence: HIGH
const INFO_ABOVE_MAX_MULT = 1.3;

export function computeStageSeverity({ observed_pct, low_pct, high_pct, requires_met }) {
  if (requires_met === false) return "unmeasured";
  if (observed_pct == null) return "unmeasured";
  if (low_pct == null || high_pct == null) return "unmeasured";

  if (observed_pct >= high_pct && observed_pct <= high_pct * INFO_ABOVE_MAX_MULT) {
    return "info_above";
  }
  if (observed_pct >= low_pct) return "ok";
  if (observed_pct >= low_pct * WATCH_MULT) return "watch";
  if (observed_pct >= low_pct * WARN_MULT) return "warn";
  return "critical";
}
