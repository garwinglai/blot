/**
 * Did the owner say something about how the picture should LOOK after it was
 * drafted, and does the draft still not reflect it?
 *
 * ⚠️ THE FAILURE THIS EXISTS FOR, live 2026-08-18. The owner wrote "for ad 2 and
 * 3, i want lighter colors for the background." Blot replied with a specific
 * promise — "soft blush or off-white" for one, "light lavender or cream" for the
 * other — and then, 22 seconds later, called confirm_ad_scenes on the shots it
 * already had. Both still read "deep muted violet (#795DA5)" verbatim, and both
 * rendered violet. propose_ad_scenes was never called again.
 *
 * The prompt already warns that a shot you NARRATE does not exist. This is the
 * same failure pointed the other way: a CHANGE was narrated and never made, and
 * the approval gate happily stamped the unchanged shots because nothing compared
 * them against what the owner had just said.
 *
 * ## Why words and not a model call
 *
 * The gate runs on the approval path, where an extra LLM round-trip costs a
 * visible pause on every single confirm. A short vocabulary of look-words is
 * enough: the owner has to name something about the picture for this to fire,
 * and a scene that already contains their word is left alone.
 *
 * ⚠️ IT FAILS OPEN, like ownerQuote and shotWasOnTheRecord. No history, no
 * timestamps, nothing recognisable as direction — the confirm proceeds. A check
 * that cannot run must not block every legitimate approval.
 */

/**
 * ⚠️ THE WORD LISTS ARE GONE, and why matters more than what replaced them.
 *
 * This used to hold SUBJECT_WORDS ("background", "logo", "layout"…) and
 * QUALIFIER_WORDS ("lighter", "cream", "violet"…) and refuse a confirm when the owner
 * had said a qualifier the scene did not answer. It was reconstructing, from
 * vocabulary, something Blot already knew — and it missed the largest direction there
 * is. Live 2026-08-19: "update ad 1, to copy this ad #Automation.png for blot".
 * Neither list contains "ad", "copy" or "branding", so the gate returned "no direction"
 * before it looked at anything, and three ads were approved with one of them wrong.
 *
 * ## Intent recognition was never the failure
 *
 * Blot understood perfectly. It read the reference and replied "large bold headline on
 * the left, a chat conversation thread on the right, wavy brand-colour blobs... I'll
 * redraft Ad 1 to keep that exact structure." Then it did not call propose_ad_scenes.
 * The colour case on 2026-08-18 is the same: it promised blush and cream, precisely,
 * and approved the violet shots 22 seconds later.
 *
 * So a better intent detector — a longer list, or a model call — fixes nothing. Both
 * times Blot knew what was wanted, said so out loud, and skipped the work. The defect
 * is prose being accepted as proof of work, the same one behind "your campaign is
 * live" with nothing built.
 *
 * ## What checks it instead
 *
 * Blot declares which shots it redrew. The tool checks the shot on file actually
 * moved. No vocabulary at either end: the judgement of what the owner meant stays
 * entirely the model's, and the only thing verified is whether the claim is true —
 * the same split as owner_words, where Blot picks the line and the tool checks it
 * appears in what the owner typed.
 *
 * The point is that skipping stops being FREE. Today a skipped redraw costs nothing:
 * no tool call, nothing notices. Afterwards it requires claiming a redraw that the
 * timestamps contradict, or omitting a shot Blot has just told the owner it changed.
 *
 * ⚠️ FAILS OPEN, like ownerQuote and shotWasOnTheRecord. No history, no timestamps,
 * nothing to compare — the confirm proceeds. A check that cannot run must never block
 * every legitimate approval.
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
