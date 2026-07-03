/**
 * CPA target posture — how aggressive the target cost-per-acquisition is.
 *
 * A real media buyer varies target CPA by margin headroom and scaling appetite:
 * a high-margin product with room to grow can pay closer to break-even to WIN
 * VOLUME; a thin-margin product PROTECTS its margin by reserving more. Blot
 * expresses that as a QUALITATIVE posture (a strategy call, no numbers — so the
 * strategist's choice schema stays numeric-free by construction), and this maps
 * it to the contribution buffer computeTargetCpa reserves:
 *
 *   target_cpa = gross_margin × (1 - buffer)
 *
 * The values sit INSIDE the range computeTargetCpa already documents (DTC
 * agencies reserve 20–30%; up to ~0.5 to protect margin). The posture just picks
 * WHERE in that range — ±0.10 around the established 0.30 balanced default. Never
 * 0: even the most aggressive posture keeps a real cushion (targeting AT
 * break-even means every sale is a wash).
 *
 *   scale_volume   → 0.20  target = 80% of gross margin (pay up to win volume)
 *   balanced       → 0.30  target = 70% (the established default — unchanged)
 *   protect_margin → 0.40  target = 60% (reserve more, profit-first)
 */

// Keep these values in sync with the enum in choiceSchema.js (cpa_target_posture).
export const CPA_POSTURES = ["scale_volume", "balanced", "protect_margin"];

const BUFFER_BY_POSTURE = {
  scale_volume: 0.20,
  balanced: 0.30,
  protect_margin: 0.40,
};

/**
 * @param {string} posture one of CPA_POSTURES
 * @returns {number} contribution buffer fraction (0..1); falls back to the
 *   balanced 0.30 for an unknown/omitted posture so target CPA is never wrong.
 */
export function postureToBufferPct(posture) {
  return BUFFER_BY_POSTURE[posture] ?? BUFFER_BY_POSTURE.balanced;
}
