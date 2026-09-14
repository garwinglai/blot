/**
 * Catches a redraw Blot claims to have made but did not: the owner asked for a
 * change, Blot said it made the change, and confirm_ad_scenes then approved a
 * shot whose drafted_at never moved.
 *
 * Blot declares which ad_indexes it redrew; this checks the shot on file
 * actually moved after the owner's direction. It does not judge what the owner
 * meant or whether the redraw is correct, only whether a claimed redraw
 * happened at all — the same split as owner_words, where Blot picks the line
 * and the tool checks it appears in what the owner typed.
 *
 * ⚠️ Fails open, like ownerQuote and shotWasOnTheRecord: no history, no
 * timestamps, or nothing claimed, and the confirm proceeds. A check that
 * cannot run must never block a legitimate approval.
 */

/**
 * The owner's message BEFORE the one approving. Direction arrives in that message and
 * the approval follows it, so a redraw claimed at confirm time has to be newer than it.
 *
 * Returns null when there is no such message, which is the fail-open case.
 */
function directionSpokeAt(history) {
  const spoken = (history || [])
    .filter((m) => m?.role === "user")
    .map((m) => Date.parse(m?.created_at || ""))
    .filter((t) => !Number.isNaN(t))
    .sort((a, b) => a - b);
  // Last is the approval itself; the one before it is where direction would have been.
  return spoken.length >= 2 ? spoken[spoken.length - 2] : null;
}

/**
 * Of the shots Blot says it redrew, which ones did not actually move?
 *
 * @param {Array} scenes   — the drafted shots, carrying drafted_at
 * @param {Array} history  — chat messages with role + created_at
 * @param {Array<number>} claimed — ad_indexes Blot claims it redrew
 * @returns {Array<number>} ad_indexes whose shot on file predates the direction
 */
export function redrawsThatNeverHappened(scenes, history, claimed) {
  const want = new Set(Array.isArray(claimed) ? claimed : []);
  if (want.size === 0) return [];
  const spokeAt = directionSpokeAt(history);
  if (spokeAt === null) return [];

  return (scenes || [])
    .filter((s) => want.has(s?.ad_index))
    .filter((s) => {
      const drafted = Date.parse(s?.drafted_at || "");
      // Unparseable is unknowable, and unknowable must not block.
      return !Number.isNaN(drafted) && drafted < spokeAt;
    })
    .map((s) => s.ad_index);
}

export function scenesDraftedAfterOwnerSpoke(scenes, history) {
  const spokenAt = (history || [])
    .filter((m) => m?.role === "user")
    .map((m) => Date.parse(m?.created_at || ""))
    .filter((t) => !Number.isNaN(t));
  if (spokenAt.length === 0) return [];
  const lastSpoke = Math.max(...spokenAt);

  return (scenes || [])
    .filter((s) => {
      const drafted = Date.parse(s?.drafted_at || "");
      return !Number.isNaN(drafted) && drafted > lastSpoke;
    })
    .map((s) => s.ad_index);
}
