"use client";

import { useEffect, useRef } from "react";

const SCROLL_THRESHOLD_PX = 48;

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
}) {
  const followingRef = useRef(true);
  const prevIsLoadingRef = useRef(false);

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
    };
    scrollContainerEl.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollContainerEl.removeEventListener("scroll", handleScroll);
  }, [scrollContainerEl]);

  useEffect(() => {
    if (!scrollContainerEl || !innerContentEl) return;
    const scrollToBottom = () => {
      if (!followingRef.current) return;
      scrollContainerEl.scrollTop = scrollContainerEl.scrollHeight;
    };
    // Initial mount (e.g. opening a long conversation) — jump immediately.
    scrollToBottom();
    const ro = new ResizeObserver(scrollToBottom);
    ro.observe(innerContentEl);
    return () => ro.disconnect();
  }, [scrollContainerEl, innerContentEl]);
}
