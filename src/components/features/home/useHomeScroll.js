"use client";

import { useCallback, useEffect, useRef } from "react";

const SCROLL_THRESHOLD_PX = 48;
// How close to the top (px) before we page in the next batch of older
// messages. Generous so the fetch starts before the user hits the very top.
const LOAD_OLDER_THRESHOLD_PX = 200;
// Sub-pixel scroll positions jitter on zoomed and fractional-DPI displays, so a
// move has to be worth more than a rounding error before it counts as the reader's.
const MOVED_UP_SLACK_PX = 1;
// How long a scrollback anchor stays valid. It's armed before the fetch and
// consumed by the height growth the prepend causes — but that growth never
// happens if the page comes back empty or the request fails. Without an expiry
// the anchor sits armed and hijacks the next unrelated height change (a new
// message, a streamed reply), yanking the viewport back up.
const PREPEND_ANCHOR_TTL_MS = 5000;
// How long after the reader's own input (a wheel, a touch, a key) an upward move still counts
// as theirs. Covers the scroll events a single gesture dispatches over the next frames.
const READER_INPUT_WINDOW_MS = 800;
// Keys that scroll the page when the focus is not in a text field.
const SCROLL_KEYS = new Set(["ArrowUp", "PageUp", "Home", " "]);

/**
 * Should the list still follow the bottom, given one scroll event?
 *
 * ⚠️ "FAR FROM THE BOTTOM" IS NOT "THE READER LEFT", AND READING IT AS SUCH IS WHAT KILLED
 * THE FOLLOW MID-REPLY. Every write this hook makes goes DOWN, to scrollHeight; only the
 * reader can move the viewport UP. Distance alone cannot tell those apart. A scroll event is
 * dispatched at the next rendering opportunity rather than at the moment of the write, so
 * when a reply lands in one big piece — a tab click that mounts cards, an approval block, a
 * whole plan — the content has already grown again by the time our own write is reported.
 * The event then shows hundreds of pixels of distance that no human created, following
 * switched itself off, and everything after that point streamed in below the fold.
 *
 * Direction is the honest signal. Shrinking content clamps scrollTop downward and so looks
 * like moving up, but it lands AT the bottom, where the first branch catches it first.
 */
export function shouldFollow({ distance, movedUp, byReader = true, following }) {
  if (distance <= SCROLL_THRESHOLD_PX) return true; // at the bottom: follow, or re-arm
  if (movedUp && byReader) return false; // the reader pulled away
  return following; // the layout moved under us — not a decision the reader made
}

/**
 * Was the last upward move the reader's own?
 *
 * ⚠️ THE BROWSER MOVES THE VIEWPORT UP TOO, AND THAT KEPT KILLING THE FOLLOW ON A TAB CLICK.
 * Direction alone was not enough: scroll anchoring shifts scrollTop when content above the
 * fold changes size, which a tab click causes several times over (the tabs going stale, the
 * thinking list mounting, the streaming bubble swapped for the saved message). Each read as
 * the reader leaving, so the owner tapped a tab and saw nothing, with Blot working below the
 * fold (dogfood 2026-09-28). The thinking list learned this first (useFollowNewest): only the
 * reader's own input stops following. A scrollbar drag counts while the pointer is down. Pure.
 */
export function readerMoved({ lastInputAt, pointerDown, now = Date.now() }) {
  return pointerDown || now - lastInputAt < READER_INPUT_WINDOW_MS;
}

/**
 * Does a pending scrollback restore win this height change?
 *
 * ⚠️ FOLLOWING OUTRANKS IT, ALWAYS. The restore pins the viewport a fixed distance from the
 * bottom, which is right for a reader sitting in scrollback and wrong for everything else:
 * applied to a reply's growth it parks the view where the reply STARTED and never moves
 * again. A reader in scrollback is a reader who moved up, so following is already off — and
 * if it is on, this is not their prepend.
 */
export function anchorWins(anchor, following, now = Date.now()) {
  if (!anchor || following) return false;
  return now - anchor.armedAt < PREPEND_ANCHOR_TTL_MS;
}

/**
 * Auto-scrolls the chat to the bottom whenever the inner content height
 * changes, unless the user has scrolled up to read older messages.
 *
 * Design notes:
 *   - The scroll trigger is a ResizeObserver on the inner content div, not
 *     React effect deps. Many things change chat height (streamed text,
 *     pipeline steps, ack content, the streaming-bubble → final-message swap,
 *     intake cards, plan cards) and threading every one of them into a deps
 *     array is brittle. The ResizeObserver catches all of them by definition.
 *   - One scroll strategy: scrollTop = scrollHeight. Instant. No
 *     scrollIntoView, no smooth animation. Smooth scrolling has a moving-
 *     target problem — when content grows mid-animation (the final-message
 *     swap at onDone is the worst case, because it can mount plan/intake
 *     cards that didn't exist in the streaming bubble), the smooth scroll
 *     lands at the pre-growth target instead of the new bottom.
 *   - Follow mode is the single source of truth for "should I scroll":
 *       ON by default and after conversationId change.
 *       ON when a new send starts — via the returned `followNow()`, called
 *         synchronously from the send handler.
 *       OFF only when the reader moves the viewport UP (see shouldFollow).
 *       Back ON when the viewport is within SCROLL_THRESHOLD_PX of the bottom.
 *   - ⚠️ Sending scrolls imperatively (followNow). Re-arming follow mode only in
 *     a passive effect on isLoading races the ResizeObserver, which can fire
 *     first and skip the send's height change until the first streamed token.
 *     The isLoading effect stays as a backstop for send paths that don't go
 *     through a handler we own.
 *
 * @returns {{ followNow: () => void }} followNow — re-arm follow mode and jump
 *   to the bottom now. Call it synchronously when a send is initiated.
 */
export function useHomeScroll({
  scrollContainerEl,
  innerContentEl,
  isLoading,
  conversationId,
  onLoadOlder,
  hasMoreOlder = false,
  isLoadingOlder = false,
}) {
  const followingRef = useRef(true);
  const prevIsLoadingRef = useRef(false);
  // Where the viewport was at the last scroll event, so the next one can tell which way the
  // reader went. Every programmatic write updates it too, so our own scrolling never reads
  // as the reader's.
  const lastScrollTopRef = useRef(0);
  // The reader's own input, so a move up can be told apart from one the layout made.
  const lastInputAtRef = useRef(0);
  const pointerDownRef = useRef(false);
  // Latest paging props, read inside the (stable) scroll listener so it never
  // needs to re-attach.
  const loadOlderRef = useRef(onLoadOlder);
  const hasMoreOlderRef = useRef(hasMoreOlder);
  const isLoadingOlderRef = useRef(isLoadingOlder);
  loadOlderRef.current = onLoadOlder;
  hasMoreOlderRef.current = hasMoreOlder;
  isLoadingOlderRef.current = isLoadingOlder;
  // When set, the next height growth is an older-page prepend: instead of
  // scrolling to the bottom, hold the viewport on the same content by keeping
  // its distance-from-bottom constant. Cleared once applied, on expiry, or
  // when a send re-arms follow mode.
  // Shape: { distanceFromBottom: number, armedAt: number }
  const prependAnchorRef = useRef(null);
  // The container as a ref so followNow can stay identity-stable — it's a
  // dependency of the send handler, which is a dependency of half the panel.
  const containerRef = useRef(null);
  containerRef.current = scrollContainerEl;

  /** Jump to the bottom and remember we put it there. */
  const jumpToBottom = useCallback((el) => {
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
  }, []);

  const followNow = useCallback(() => {
    followingRef.current = true;
    // A send outranks any pending scrollback restore. Leaving it armed would
    // send the next resize (the user's own message) through the prepend branch.
    prependAnchorRef.current = null;
    const el = containerRef.current;
    if (el) jumpToBottom(el);
  }, [jumpToBottom]);

  useEffect(() => {
    followingRef.current = true;
    prependAnchorRef.current = null;
  }, [conversationId]);

  useEffect(() => {
    if (isLoading && !prevIsLoadingRef.current) {
      followingRef.current = true;
    }
    prevIsLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    if (!scrollContainerEl) return;
    const handleScroll = () => {
      const top = scrollContainerEl.scrollTop;
      const distance = scrollContainerEl.scrollHeight - top - scrollContainerEl.clientHeight;
      const movedUp = top < lastScrollTopRef.current - MOVED_UP_SLACK_PX;
      lastScrollTopRef.current = top;
      const byReader = readerMoved({ lastInputAt: lastInputAtRef.current, pointerDown: pointerDownRef.current });
      followingRef.current = shouldFollow({ distance, movedUp, byReader, following: followingRef.current });

      // Near the top → page in earlier messages. Snapshot the distance from the
      // bottom now so the ResizeObserver can restore the viewport after the
      // prepend grows the content upward (no scroll jump).
      if (
        top < LOAD_OLDER_THRESHOLD_PX
        && hasMoreOlderRef.current
        && !isLoadingOlderRef.current
        && loadOlderRef.current
      ) {
        // ⚠️ ONLY A READER IN SCROLLBACK GETS AN ANCHOR. A conversation shorter than a couple
        // of screens sits at scrollTop 0 while following the bottom perfectly happily, and
        // arming there hands the next reply's growth to the restore branch — which pins the
        // view where the reply started. Page either way; anchor only when they have left.
        if (!followingRef.current) {
          prependAnchorRef.current = {
            distanceFromBottom: scrollContainerEl.scrollHeight - top,
            armedAt: Date.now(),
          };
        }
        loadOlderRef.current();
      }
    };
    const markInput = () => { lastInputAtRef.current = Date.now(); };
    const onKey = (e) => { if (SCROLL_KEYS.has(e.key)) markInput(); };
    // Only a press on the container itself is its scrollbar; a press on a tab or a card is not a scroll.
    const onPointerDown = (e) => { if (e.target === scrollContainerEl) pointerDownRef.current = true; };
    const onPointerUp = () => { pointerDownRef.current = false; };
    scrollContainerEl.addEventListener("scroll", handleScroll, { passive: true });
    scrollContainerEl.addEventListener("wheel", markInput, { passive: true });
    scrollContainerEl.addEventListener("touchmove", markInput, { passive: true });
    scrollContainerEl.addEventListener("keydown", onKey);
    scrollContainerEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      scrollContainerEl.removeEventListener("scroll", handleScroll);
      scrollContainerEl.removeEventListener("wheel", markInput);
      scrollContainerEl.removeEventListener("touchmove", markInput);
      scrollContainerEl.removeEventListener("keydown", onKey);
      scrollContainerEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [scrollContainerEl]);

  useEffect(() => {
    if (!scrollContainerEl || !innerContentEl) return;
    const onResize = () => {
      // Older-page prepend: keep the viewport anchored on the same message by
      // preserving distance-from-bottom, rather than yanking to the bottom.
      const anchor = prependAnchorRef.current;
      if (anchor) {
        prependAnchorRef.current = null;
        if (anchorWins(anchor, followingRef.current)) {
          scrollContainerEl.scrollTop = scrollContainerEl.scrollHeight - anchor.distanceFromBottom;
          lastScrollTopRef.current = scrollContainerEl.scrollTop;
          return;
        }
        // Expired, or a send took over — fall through to normal follow.
      }
      if (!followingRef.current) return;
      jumpToBottom(scrollContainerEl);
    };
    // Initial mount (e.g. opening a long conversation) — jump immediately.
    if (followingRef.current) jumpToBottom(scrollContainerEl);
    const ro = new ResizeObserver(onResize);
    ro.observe(innerContentEl);
    return () => ro.disconnect();
  }, [scrollContainerEl, innerContentEl, jumpToBottom]);

  return { followNow };
}
