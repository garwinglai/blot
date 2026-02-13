"use client";

import { useEffect, useRef } from "react";

/**
 * Scrolls messages end into view. Smooth on content change, instant when conversation loads.
 */
export function useHomeScroll({
  displayMessages,
  streamingContent,
  thinkingContent,
  isLoading,
  isFetchingConversation,
  messages,
  messagesEndRef,
}) {
  const wasFetchingRef = useRef(false);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayMessages, isLoading, streamingContent, thinkingContent, messagesEndRef]);

  useEffect(() => {
    if (wasFetchingRef.current && !isFetchingConversation && messages.length > 0) {
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "instant" });
      });
    }
    wasFetchingRef.current = isFetchingConversation;
  }, [isFetchingConversation, messages, messagesEndRef]);
}
