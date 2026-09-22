/**
 * How long the build takes, in the same words wherever it is said.
 *
 * Two surfaces promise this: the chat's resting status while the turn runs, and the
 * Campaigns panel's building row. They are on opposite sides of the wire and drifted
 * apart the moment either was edited, which reads as two different estimates for one
 * wait. No imports, because the chat bundle reads it too.
 */
export const BUILD_ESTIMATE = "About 2-3 minutes";

/**
 * The same estimate as a tail on a status line.
 *
 * ⚠️ SHORT ENOUGH TO SURVIVE THE HEADER. The thinking indicator's header is one line
 * sharing its row with a clock and a chevron, and it truncates — live 2026-09-22 it read
 * "Writing your angles, hooks and copy, and drawing up the pictur…", which is a promise
 * about a wait with the promise cut off. A parenthetical carries the number in four
 * characters where a clause took twenty-six.
 */
export const BUILD_ESTIMATE_PHRASE = "(2-3 min)";
