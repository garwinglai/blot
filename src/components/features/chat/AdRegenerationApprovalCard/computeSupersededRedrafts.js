/**
 * Given chat messages in chronological order, work out which redraft cards are
 * SUPERSEDED, and what the card that replaced them has to carry forward.
 *
 * The invariant: at most one live redraft proposal per ad. Ask Blot to redraft
 * ad 1 twice and you get two cards; only the newer one is a live decision. The
 * older one stays in the transcript as a record, without buttons.
 *
 * INHERITANCE is the other half of that invariant, and it was missing. Ask for a
 * new image AND a new headline, then redraw just the image off the card before
 * approving anything, and the second card covers only the image. Collapsing the
 * first one took the headline with it — a proposal the user had paid for, had
 * not rejected, and could no longer reach. So a superseding card inherits the
 * rows the older one still had pending and the new one does NOT cover.
 *
 * Safe because inheritance never crosses a write: nothing was approved, so the
 * ad the inherited copy was drafted against is still the ad on screen. And if
 * the user edited that field in the form meanwhile, every write states the value
 * it was drafted against, so the approve is refused and they're asked.
 *
 * Keyed per ad, not globally — two different ads should each be able to hold a
 * live card. Same shape as computeSupersededUseCreativeIds, which solves the
 * same collision for "Use creative".
 *
 * Derived every render from the persisted messages, so reloads and navigation
 * stay consistent with zero extra DB state. Resolved cards (applied / kept as
 * is) are skipped — they already render their own final state.
 */

/** What a row is about, so a newer row can replace the older one for the same part. */
function rowKey(change) {
  return change?.kind === "media" ? "media" : `copy:${change?.field}`;
}

export function computeRedraftSupersession(messages) {
  const liveByAd = new Map(); // "plan:ad" -> { id, rows }
  const superseded = new Set();
  const inherited = new Map(); // message id -> rows carried in from the card it replaced

  for (const m of Array.isArray(messages) ? messages : []) {
    if (m?.role !== "assistant" || !m?.id) continue;
    const pa = m?.metadata?.pending_action;
    if (pa?.action !== "propose_ad_regeneration") continue;
    if ((m.metadata?.pending_action_status || "pending") !== "pending") continue;
    const { plan_id: planId, ad_index: adIndex } = pa.payload || {};
    if (!planId || !Number.isInteger(adIndex)) continue;

    const key = `${planId}:${adIndex}`;
    const own = (Array.isArray(pa.payload?.changes) ? pa.payload.changes : []).filter(Boolean);
    const prev = liveByAd.get(key);

    let carried = [];
    if (prev) {
      superseded.add(prev.id);
      const covered = new Set(own.map(rowKey));
      carried = prev.rows.filter(
        // An `unchanged` row has nothing to apply, so carrying it forward would
        // add a row the user can't act on.
        (r) => !covered.has(rowKey(r)) && !r.unchanged,
      );
    }
    if (carried.length) inherited.set(m.id, carried);
    // What the live card effectively holds, so a THIRD card inherits from the
    // chain rather than only from the card immediately before it.
    liveByAd.set(key, { id: m.id, rows: [...own, ...carried] });
  }
  return { superseded, inherited };
}

/** Back-compat shim for callers that only need the collapse. */
export function computeSupersededRedraftIds(messages) {
  return computeRedraftSupersession(messages).superseded;
}
