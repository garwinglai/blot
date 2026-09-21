/**
 * How long the build takes, in the same words wherever it is said.
 *
 * Two surfaces promise this: the chat's resting status while the turn runs, and the
 * Campaigns panel's building row. They are on opposite sides of the wire and drifted
 * apart the moment either was edited, which reads as two different estimates for one
 * wait. No imports, because the chat bundle reads it too.
 */
export const BUILD_ESTIMATE = "About 2-3 minutes";

/** The same estimate inside a sentence, for the status line. */
export const BUILD_ESTIMATE_PHRASE = "normally takes 2-3 minutes";
