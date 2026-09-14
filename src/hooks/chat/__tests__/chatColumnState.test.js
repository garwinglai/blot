import { describe, it, expect } from "vitest";
import { isHistoryLoading, isEmptyThread } from "../chatColumnState";

/**
 * ⚠️ An empty chat column looks the same whether rows are still loading, never
 * coming, or already on screen and scrolled past, so each case is named and
 * checked separately below.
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

  /** ⚠️ A real zero is not a load. A skeleton here would promise messages that are never coming. */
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
   * ⚠️ `null` means the read is still out. Treating it as empty would throw the
   * reader back to the greeting on every conversation switch.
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
   * ⚠️ The failure banner lives in the active view only. A turn that just failed
   * must not take its own explanation off screen with it.
   */
  it("keeps the thread when the last turn errored", () => {
    expect(isEmptyThread(empty({ hasError: true }))).toBe(false);
  });
});
