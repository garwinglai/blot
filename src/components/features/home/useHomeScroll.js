"use client";

import { useEffect, useRef } from "react";

const SCROLL_THRESHOLD_PX = 48;
// How close to the top (px) before we page in the next batch of older
// messages. Generous so the fetch starts before the user hits the very top.
const LOAD_OLDER_THRESHOLD_PX = 200;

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
 *       ON when a new send starts (isLoading false → true).
 *       OFF when the user scrolls up past SCROLL_THRESHOLD_PX from bottom.
 *       Back ON when they scroll back within threshold.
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
  // its distance-from-bottom constant. Cleared once applied.
  const prependDistanceFromBottomRef = useRef(null);

  useEffect(() => {
    followingRef.current = true;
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
        prependDistanceFromBottomRef.current =
          scrollContainerEl.scrollHeight - scrollContainerEl.scrollTop;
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
      if (prependDistanceFromBottomRef.current != null) {
        scrollContainerEl.scrollTop =
          scrollContainerEl.scrollHeight - prependDistanceFromBottomRef.current;
        prependDistanceFromBottomRef.current = null;
        return;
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
}
