/**
 * v5 Phase F — Stable finding ID hash for dedup across analyzer ticks.
 *
 * Master §12: "Stable IDs for dedup across ticks — every finding has a
 *             stable ID; re-firing same trigger reuses same ID until
 *             user_actioned or auto_resolved."
 *
 * Hash inputs (deterministic):
 *   - planId          : campaign_plans.id (UUID string)
 *   - branchId        : one of master §10's 11 branch IDs
 *                       (e.g., "hook_failure", "kill_signal")
 *   - affectedTarget  : the specific stage/entity the finding is about
 *                       (e.g., "stage:hook", "ad:abc123", "campaign")
 *   - planVersion     : campaign_plans.version (int) — version bump
 *                       intentionally yields a NEW id so finding state
 *                       does not bleed across plan regenerations
 *
 * SHA-256 truncated to 16 hex chars (64 bits) prefixed with "v5f_" so the id
 * is recognizable in DB inspection. 64 bits is collision-safe at the
 * per-plan scale (≪ 2^32 findings per plan ever expected).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §12 | confidence: HIGH (locked).
 */

import { createHash } from "node:crypto";

const PREFIX = "v5f_";

/**
 * @param {object} args
 * @param {string} args.planId
 * @param {string} args.branchId
 * @param {string} args.affectedTarget
 * @param {number|string} args.planVersion
 * @returns {string} stable id, e.g. "v5f_a1b2c3d4e5f60718"
 */
export function findStableId({ planId, branchId, affectedTarget, planVersion } = {}) {
  if (!planId || !branchId || !affectedTarget || planVersion == null) {
    throw new Error("findStableId: planId, branchId, affectedTarget, planVersion all required");
  }
  const payload = `${planId}|${branchId}|${affectedTarget}|${planVersion}`;
  const hex = createHash("sha256").update(payload).digest("hex").slice(0, 16);
  return `${PREFIX}${hex}`;
}

export const STABLE_ID_PREFIX = PREFIX;
