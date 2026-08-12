"use client";

import { useCallback, useEffect, useRef } from "react";

const SCROLL_THRESHOLD_PX = 48;
// How close to the top (px) before we page in the next batch of older
// messages. Generous so the fetch starts before the user hits the very top.
const LOAD_OLDER_THRESHOLD_PX = 200;
// How long a scrollback anchor stays valid. It's armed before the fetch and
// consumed by the height growth the prepend causes — but that growth never
// happens if the page comes back empty or the request fails. Without an expiry
// the anchor sits armed and hijacks the next unrelated height change (a new
// message, a streamed reply), yanking the viewport back up.
const PREPEND_ANCHOR_TTL_MS = 5000;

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
 *       OFF when the user scrolls up past SCROLL_THRESHOLD_PX from bottom.
 *       Back ON when they scroll back within threshold.
 *   - Sending scrolls IMPERATIVELY (followNow), it does not merely grant the
 *     next resize permission to scroll. The old design re-armed follow mode in
 *     a passive effect on isLoading, which races the ResizeObserver: the
 *     optimistic user message and isLoading:true land in one commit, and RO
 *     notifications are delivered during the browser's rendering step while
 *     passive effects run on a separate scheduler task. When RO won that race
 *     the send's height change was skipped, and nothing re-checked until the
 *     first streamed token seconds later. The isLoading effect stays as a
 *     backstop for send paths that don't go through a handler we own.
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

  const followNow = useCallback(() => {
    followingRef.current = true;
    // A send outranks any pending scrollback restore. Leaving it armed would
    // send the next resize (the user's own message) through the prepend branch.
    prependAnchorRef.current = null;
    const el = containerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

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
      const distance =
        scrollContainerEl.scrollHeight
        - scrollContainerEl.scrollTop
        - scrollContainerEl.clientHeight;
      followingRef.current = distance < SCROLL_THRESHOLD_PX;

      // Near the top → page in earlier messages. Snapshot the distance from the
      // bottom now so the ResizeObserver can restore the viewport after the
      // prepend grows the content upward (no scroll jump).
      if (
        scrollContainerEl.scrollTop < LOAD_OLDER_THRESHOLD_PX
        && hasMoreOlderRef.current
        && !isLoadingOlderRef.current
        && loadOlderRef.current
      ) {
        prependAnchorRef.current = {
          distanceFromBottom: scrollContainerEl.scrollHeight - scrollContainerEl.scrollTop,
          armedAt: Date.now(),
        };
        loadOlderRef.current();
      }
    };
    scrollContainerEl.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollContainerEl.removeEventListener("scroll", handleScroll);
  }, [scrollContainerEl]);

  useEffect(() => {
    if (!scrollContainerEl || !innerContentEl) return;
    const onResize = () => {
      // Older-page prepend: keep the viewport anchored on the same message by
      // preserving distance-from-bottom, rather than yanking to the bottom.
      const anchor = prependAnchorRef.current;
      if (anchor) {
        prependAnchorRef.current = null;
        if (Date.now() - anchor.armedAt < PREPEND_ANCHOR_TTL_MS) {
          scrollContainerEl.scrollTop =
            scrollContainerEl.scrollHeight - anchor.distanceFromBottom;
          return;
        }
        // Expired — the page never landed. Fall through to normal follow.
      }
      if (!followingRef.current) return;
      scrollContainerEl.scrollTop = scrollContainerEl.scrollHeight;
    };
    // Initial mount (e.g. opening a long conversation) — jump immediately.
    if (followingRef.current) scrollContainerEl.scrollTop = scrollContainerEl.scrollHeight;
    const ro = new ResizeObserver(onResize);
    ro.observe(innerContentEl);
    return () => ro.disconnect();
  }, [scrollContainerEl, innerContentEl]);

  return { followNow };
}
