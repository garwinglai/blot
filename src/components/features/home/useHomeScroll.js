"use client";

import { useEffect, useRef } from "react";

const SCROLL_THRESHOLD_PX = 48;
const STREAMING_THROTTLE_MS = 100;

/**
 * Auto-scrolls the chat to the bottom as new content streams in.
 * Pauses when the user scrolls up; resumes on new message or conversation change.
 */
export function useHomeScroll({
  displayMessages,
  streamingContent,
  thinkingContent,
  isLoading,
  isFetchingConversation,
  messages,
  messagesEndRef,
  scrollContainerEl,
  conversationId,
}) {
  const wasFetchingRef = useRef(false);
  const lastScrollRef = useRef(0);
  const userScrolledRef = useRef(false);
  const isProgrammaticRef = useRef(false);
  const prevIsLoadingRef = useRef(false);

  // Reset scroll lock on conversation change
  useEffect(() => {
    userScrolledRef.current = false;
  }, [conversationId]);

  // Reset scroll lock when a new streaming session starts (isLoading: false → true)
  useEffect(() => {
    if (isLoading && !prevIsLoadingRef.current) {
      userScrolledRef.current = false;
    }
    prevIsLoadingRef.current = isLoading;
  }, [isLoading]);

  // Listen for user scroll on the actual scroll container.
  // scrollContainerEl is a DOM element (via callback ref / useState), so this
  // effect re-runs when ActiveView mounts and the element becomes available.
  useEffect(() => {
    if (!scrollContainerEl) return;

    const handleScroll = () => {
      if (isProgrammaticRef.current) return;
      const distanceFromBottom = scrollContainerEl.scrollHeight - scrollContainerEl.scrollTop - scrollContainerEl.clientHeight;
      userScrolledRef.current = distanceFromBottom > SCROLL_THRESHOLD_PX;
    };

    scrollContainerEl.addEventListener("scroll", handleScroll, { passive: true });
    return () => scrollContainerEl.removeEventListener("scroll", handleScroll);
  }, [scrollContainerEl]);

  // Auto-scroll to bottom when new content arrives, unless user scrolled away
  useEffect(() => {
    if (userScrolledRef.current) return;
    if (!scrollContainerEl) return;

    if (streamingContent) {
      const now = Date.now();
      if (now - lastScrollRef.current < STREAMING_THROTTLE_MS) return;
      lastScrollRef.current = now;
      // Instant scroll during streaming avoids smooth-animation timing conflicts
      isProgrammaticRef.current = true;
      scrollContainerEl.scrollTop = scrollContainerEl.scrollHeight;
      requestAnimationFrame(() => { isProgrammaticRef.current = false; });
    } else {
      isProgrammaticRef.current = true;
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => { isProgrammaticRef.current = false; }, 400);
    }
  }, [displayMessages, isLoading, streamingContent, thinkingContent, messagesEndRef, scrollContainerEl]);

  // Instant scroll when conversation first loads
  useEffect(() => {
    if (wasFetchingRef.current && !isFetchingConversation && messages.length > 0) {
      userScrolledRef.current = false;
      requestAnimationFrame(() => {
        isProgrammaticRef.current = true;
        messagesEndRef.current?.scrollIntoView({ behavior: "instant" });
        requestAnimationFrame(() => { isProgrammaticRef.current = false; });
      });
    }
    wasFetchingRef.current = isFetchingConversation;
  }, [isFetchingConversation, messages, messagesEndRef]);
}
