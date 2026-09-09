/**
 * What the chat column should be showing when it has no messages to show.
 *
 * The column has three empty-looking states and only one of them is legitimate,
 * so they were being told apart by whichever loading flag happened to be true.
 * That left windows where none of them was, and the column painted a composer
 * pinned to the bottom of a black card with nothing above it and nothing coming.
 * Reported 2026-09-08 as "logging in shows a blank screen with just the chatbox".
 *
 * Pure so it can be tested without a DOM — the project has no renderHook.
 */

/**
 * Are this conversation's rows still on their way?
 *
 * ⚠️ IT ASKS WHETHER THE ROWS ARE HERE, NOT WHETHER SWR IS BUSY, AND THAT IS THE
 * DIFFERENCE BETWEEN A SKELETON AND A VOID. The old test was
 * `isFetchingConversation`, which is false in three separate windows where
 * nothing has been painted yet:
 *
 *   - the frame the conversation id changes, before a request has gone out;
 *   - a warm SWR cache hit, which reports no fetch at all;
 *   - the frame a response lands, while the rows are still being copied into
 *     local state by an effect that has not run yet.
 *
 * Each of those rendered an empty message list. Asking for the rows themselves
 * covers all three with one question.
 *
 * ⚠️ AND IT STOPS AT A REAL ANSWER OF ZERO. A conversation the server says is
 * empty is not loading, and a skeleton over it promises messages that are never
 * coming. That case belongs to `isEmptyThread`.
 *
 * @param {object} s
 * @param {string|null} s.conversationId  the open conversation, if any
 * @param {number} s.renderedCount        messages actually on screen
 * @param {number|null} s.serverCount     rows the server reports, null while unknown
 * @param {boolean} s.isStreaming         a turn is in flight
 * @param {boolean} s.hasPendingMessage   an optimistic bubble is standing in
 * @returns {boolean}
 */
export function isHistoryLoading({
  conversationId,
  renderedCount,
  serverCount,
  isStreaming,
  hasPendingMessage,
}) {
  if (!conversationId) return false;
  if (renderedCount > 0) return false;
  if (isStreaming || hasPendingMessage) return false;
  return serverCount === null || serverCount > 0;
}

/**
 * Is this an open conversation that the server says holds nothing at all?
 *
 * ⚠️ A REACHABLE STATE, NOT A THEORETICAL ONE. The conversation row is minted
 * before the first turn is sent, so any send that dies between those two — a
 * refused turn, a dropped connection, a tab closed mid-request — leaves a
 * conversation that exists and says nothing. The chat column had no answer for
 * it: the message list maps an empty array, so the reader got a composer at the
 * bottom of a black column. The caller sends these to the idle view instead,
 * which is the same composer with the greeting back above it.
 *
 * ⚠️ ONLY ON A REAL ZERO. `serverCount === null` means the read is still out,
 * and treating that as empty would flip the whole column on every conversation
 * switch.
 *
 * ⚠️ AN ERROR KEEPS THE THREAD. The failure banner lives above the composer in
 * the active view and has nowhere to go in the idle one, so a turn that just
 * blew up must not take its own explanation off screen with it.
 *
 * @param {object} s
 * @param {number} s.renderedCount
 * @param {number|null} s.serverCount
 * @param {boolean} s.isStreaming
 * @param {boolean} s.hasPendingMessage
 * @param {boolean} s.hasStreamingText  ack or streamed text already on screen
 * @param {boolean} s.hasError
 * @returns {boolean}
 */
export function isEmptyThread({
  renderedCount,
  serverCount,
  isStreaming,
  hasPendingMessage,
  hasStreamingText,
  hasError,
}) {
  if (serverCount !== 0) return false;
  if (renderedCount > 0) return false;
  if (isStreaming || hasPendingMessage || hasStreamingText) return false;
  return !hasError;
}
