/**
 * What the chat column should be showing when it has no messages to show.
 *
 * The column has three empty-looking states and only one of them is legitimate.
 * These functions tell them apart by asking whether rows exist, not by which
 * loading flag happens to be true.
 *
 * Pure so it can be tested without a DOM — the project has no renderHook.
 */

/**
 * Are this conversation's rows still on their way?
 *
 * ⚠️ Asks whether the rows are here, not whether SWR is busy. An SWR-busy check
 * is false in three windows where nothing has been painted yet:
 *
 *   - the frame the conversation id changes, before a request has gone out;
 *   - a warm SWR cache hit, which reports no fetch at all;
 *   - the frame a response lands, while the rows are still being copied into
 *     local state by an effect that has not run yet.
 *
 * Asking for the rows themselves covers all three with one question.
 *
 * ⚠️ Stops at a real answer of zero. A conversation the server says is empty is
 * not loading, and a skeleton over it promises messages that are never coming.
 * That case belongs to `isEmptyThread`.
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
 * ⚠️ A reachable state, not a theoretical one. The conversation row is minted
 * before the first turn is sent, so a send that dies before that (a refused
 * turn, a dropped connection, a tab closed mid-request) leaves a conversation
 * that exists and says nothing. The caller sends these to the idle view, which
 * is the composer with the greeting above it, instead of an empty message list.
 *
 * ⚠️ Only on a real zero. `serverCount === null` means the read is still out,
 * and treating that as empty would flip the whole column on every conversation
 * switch.
 *
 * ⚠️ An error keeps the thread. The failure banner lives above the composer in
 * the active view and has nowhere to go in the idle one.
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
