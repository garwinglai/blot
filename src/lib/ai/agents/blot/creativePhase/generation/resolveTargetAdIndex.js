/**
 * Resolve the concrete ad box a creative will bind into, so the chat card can
 * show a definite "Use creative for Ad N" label instead of deferring the choice
 * to click time.
 *
 * Mirrors resolveBindTarget's precedence so the label matches the box the bind
 * actually lands in:
 *   - explicit/focused adIndex (when that box exists) — wins even if complete,
 *     so refining a finished ad's image re-binds into the SAME box
 *   - else the first open box already tagged with this angle
 *   - else the first open box
 *
 * Returns the integer ad_index, or null when there's no box to target (empty
 * draft, or every box already complete and none focused). A null index renders
 * the plain "Use this creative" label and lets the bind endpoint report "no open
 * box" rather than silently overwriting a finished ad.
 */

import { resolveBindTarget } from "@/lib/ads/cohortDraft/cohortDraftShape";

export function resolveTargetAdIndex(creatives, { adIndex = null, angle = null } = {}) {
  if (!Array.isArray(creatives) || creatives.length === 0) return null;
  if (Number.isInteger(adIndex) && creatives.some((c) => c?.ad_index === adIndex)) {
    return adIndex;
  }
  const idx = resolveBindTarget(creatives, { angle });
  return idx === -1 ? null : creatives[idx]?.ad_index ?? null;
}
