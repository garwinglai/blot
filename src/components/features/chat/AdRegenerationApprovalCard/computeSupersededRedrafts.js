/**
 * Given chat messages in chronological order, return the Set of message ids
 * whose redraft card is SUPERSEDED — an older still-pending proposal for the
 * same ad that a newer one has replaced.
 *
 * The invariant: at most one live redraft proposal per ad. Ask Blot to redraft
 * ad 1 twice and you get two cards; only the newer one is a live decision. The
 * older one stays in the transcript as a record, without buttons, because
 * approving it would apply copy drafted against a version of the ad that no
 * longer exists.
 *
 * Keyed per ad, not globally — two different ads should each be able to hold a
 * live card. Same shape as computeSupersededUseCreativeIds, which solves the
 * same collision for "Use creative".
 *
 * Derived every render from the persisted messages, so reloads and navigation
 * stay consistent with zero extra DB state. Resolved cards (applied / kept as
 * is) are skipped — they already render their own final state.
 */
export function computeSupersededRedraftIds(messages) {
  const latestByAd = new Map(); // "plan:ad" -> most recent pending message id
  const superseded = new Set();
  for (const m of Array.isArray(messages) ? messages : []) {
    if (m?.role !== "assistant" || !m?.id) continue;
    const pa = m?.metadata?.pending_action;
    if (pa?.action !== "propose_ad_regeneration") continue;
    if ((m.metadata?.pending_action_status || "pending") !== "pending") continue;
    const { plan_id: planId, ad_index: adIndex } = pa.payload || {};
    if (!planId || !Number.isInteger(adIndex)) continue;
    const key = `${planId}:${adIndex}`;
    const prev = latestByAd.get(key);
    if (prev) superseded.add(prev);
    latestByAd.set(key, m.id);
  }
  return superseded;
}
