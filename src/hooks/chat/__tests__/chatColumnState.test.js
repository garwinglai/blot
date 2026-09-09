import { describe, it, expect } from "vitest";
import { isHistoryLoading, isEmptyThread } from "../chatColumnState";

/**
 * ⚠️ THESE GUARD A BLANK SCREEN, WHICH IS THE ONE BUG NOBODY REPORTS ACCURATELY.
 * An empty chat column looks identical whether the rows are two hundred
 * milliseconds away, never coming, or already on screen and scrolled past — so
 * the only way to keep the three apart is to name each one and hold it here.
 * Reported 2026-09-08 as "logging in shows a blank screen with just the chatbox".
 */

const loading = (over) => ({
  conversationId: "c1",
  renderedCount: 0,
  serverCount: null,
  isStreaming: false,
  hasPendingMessage: false,
  ...over,
});

const empty = (over) => ({
  renderedCount: 0,
  serverCount: 0,
  isStreaming: false,
  hasPendingMessage: false,
  hasStreamingText: false,
  hasError: false,
  ...over,
});

describe("isHistoryLoading", () => {
  it("is false with no conversation open — that is the idle view's job", () => {
    expect(isHistoryLoading(loading({ conversationId: null }))).toBe(false);
  });

  /**
   * The three windows the old `isFetchingConversation` test missed. Each one
   * rendered a composer at the bottom of an empty column.
   */
  it("covers the frame before a request has gone out", () => {
    // Nothing fetched, nothing rendered, nothing streaming.
    expect(isHistoryLoading(loading({ serverCount: null }))).toBe(true);
  });

  it("covers a warm cache hit whose rows have not reached local state", () => {
    // The server answer is in hand and says there are messages; the sync effect
    // that copies them into state has not run yet.
    expect(isHistoryLoading(loading({ serverCount: 6, renderedCount: 0 }))).toBe(true);
  });

  it("stops as soon as a row is on screen", () => {
    expect(isHistoryLoading(loading({ serverCount: 6, renderedCount: 6 }))).toBe(false);
  });

  /**
   * ⚠️ A REAL ZERO IS NOT A LOAD. A skeleton here promises messages that are
   * never coming, and it would never come down.
   */
  it("is false once the server has answered that there is nothing", () => {
    expect(isHistoryLoading(loading({ serverCount: 0 }))).toBe(false);
  });

  /**
   * A send in flight owns the column: the optimistic bubble and the thinking
   * indicator are the loading state, and a skeleton under them reads as a second
   * conversation arriving.
   */
  it("defers to a turn in flight", () => {
    expect(isHistoryLoading(loading({ isStreaming: true }))).toBe(false);
    expect(isHistoryLoading(loading({ hasPendingMessage: true }))).toBe(false);
  });
});

describe("isEmptyThread", () => {
  it("is true for a conversation the server says holds nothing", () => {
    expect(isEmptyThread(empty())).toBe(true);
  });

  /**
   * ⚠️ THE ONE THAT MUST NOT MISFIRE. `null` means the read is still out, and
   * treating it as empty would throw the reader back to the greeting on every
   * conversation switch.
   */
  it("is false while the server has not answered", () => {
    expect(isEmptyThread(empty({ serverCount: null }))).toBe(false);
  });

  it("is false the moment anything is on screen", () => {
    expect(isEmptyThread(empty({ renderedCount: 1 }))).toBe(false);
    expect(isEmptyThread(empty({ hasStreamingText: true }))).toBe(false);
  });

  /**
   * The row is minted before the first turn is sent, so the server legitimately
   * reports zero for a beat while the send that will fill it is in flight.
   * Flipping to the greeting there would yank the thread out from under a live
   * turn.
   */
  it("is false while the first turn is still being sent", () => {
    expect(isEmptyThread(empty({ isStreaming: true }))).toBe(false);
    expect(isEmptyThread(empty({ hasPendingMessage: true }))).toBe(false);
  });

  /**
   * ⚠️ THE FAILURE BANNER LIVES IN THE ACTIVE VIEW ONLY. A turn that just blew
   * up must not take its own explanation off screen with it.
   */
  it("keeps the thread when the last turn errored", () => {
    expect(isEmptyThread(empty({ hasError: true }))).toBe(false);
  });
});
