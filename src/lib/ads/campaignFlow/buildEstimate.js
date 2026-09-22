/**
 * How long the build takes, in the same words wherever it is said.
 *
 * Two surfaces promise this: the chat's resting status while the turn runs, and the
 * Campaigns panel's building row. They are on opposite sides of the wire and drifted
 * apart the moment either was edited, which reads as two different estimates for one
 * wait. No imports, because the chat bundle reads it too.
 */
/**
 * ⚠️ MEASURED, NOT GUESSED, AND IT WENT UP. Live turns on 2026-09-22: a four-ad set took
 * 227s and a two-ad set 93s. The step art-directs every picture before the owner sees
 * anything and redraws the ones that come back wrong, so it scales with the ad count —
 * and the number has to cover the set that takes longest, because a promise of three
 * minutes broken at 3:50 is worse than a promise of four kept at three.
 */
export const BUILD_ESTIMATE = "About 3-4 minutes";

/**
 * The same estimate as a tail on a status line.
 *
 * ⚠️ SHORT ENOUGH TO SURVIVE THE HEADER. The thinking indicator's header is one line
 * sharing its row with a clock and a chevron, and it truncates — live 2026-09-22 it read
 * "Writing your angles, hooks and copy, and drawing up the pictur…", which is a promise
 * about a wait with the promise cut off. A parenthetical carries the number in four
 * characters where a clause took twenty-six.
 */
export const BUILD_ESTIMATE_PHRASE = "(3-4 min)";
