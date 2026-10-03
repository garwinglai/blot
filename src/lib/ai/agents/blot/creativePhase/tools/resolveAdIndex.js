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
 * ⚠️ AND THE MODEL'S INDEX IS NOT THE USER NAMING AN AD (live test 2026-10-03). With Ad 7 open, the
 * Regenerate button's "for this ad" came back as ad_index 9, the ad last worked on earlier in the
 * chat, and Ad 10 was redrawn. A model's index beats the open ad only when the owner's own message
 * this turn names that ad ("ad 10"); otherwise the ad they are looking at wins.
 *
 * @param {Object} args
 * @param {number|null|undefined} args.explicit  — ad_index from the tool call
 * @param {number|null|undefined} args.ctxActive — ctx.activeAdIndex, from the surface
 * @param {string|null} [args.userMessage] — the owner's message this turn
 * @returns {number|null} the ad_index to act on, or null to ask
 */
export function resolveAdIndex({ explicit, ctxActive, userMessage = null } = {}) {
  const passed = Number.isInteger(explicit) && explicit >= 0 ? explicit : null;
  const open = Number.isInteger(ctxActive) && ctxActive >= 0 ? ctxActive : null;
  if (passed != null && open != null && passed !== open && userMessage != null && !namesAd(userMessage, passed)) return open;
  return passed ?? open;
}

/** Whether a message names this ad by its number as the owner sees it ("ad 10", "Ad #10"). Pure. */
export function namesAd(message, adIndex) {
  return new RegExp(`\\bad\\s*#?\\s*${adIndex + 1}\\b`, "i").test(String(message || ""));
}
