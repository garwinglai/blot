/**
 * Which ad a per-ad action is about.
 *
 * Two sources, in order, and no third:
 *   1. the index the model passed, because the user named an ad
 *   2. the index the SURFACE carried, because the user acted on a specific ad
 *
 * ⚠️ THERE USED TO BE A THIRD, AND IT WAS THE BUG. Both tools fell back to
 * `phase_state.last_active_ad_index` — a value that outlives the user's
 * attention. Dogfooded 2026-08-13 on a live account: the owner clicked Regenerate
 * on ad 2, and the edit landed on ad 1, because last_active_ad_index was 0 from
 * a build that had finished minutes earlier. The ad they were looking at lost to
 * a number left over from something else.
 *
 * Removing it makes the honest answer reachable. Both callers already have the
 * right words written for it — "ad_index was omitted and no ad is focused. Ask
 * the user which ad they mean." — and that branch could never run while a stale
 * index was there to catch first. Asking which ad costs one line of chat; editing
 * the wrong ad costs an image generation and the owner's trust in every other
 * thing on the page.
 *
 * Pure, and deliberately so: the removed fallback was the only reason this
 * needed a database read.
 *
 * @param {Object} args
 * @param {number|null|undefined} args.explicit  — ad_index from the tool call
 * @param {number|null|undefined} args.ctxActive — ctx.activeAdIndex, from the surface
 * @returns {number|null} the ad_index to act on, or null to ask
 */
export function resolveAdIndex({ explicit, ctxActive } = {}) {
  if (Number.isInteger(explicit) && explicit >= 0) return explicit;
  if (Number.isInteger(ctxActive) && ctxActive >= 0) return ctxActive;
  return null;
}
