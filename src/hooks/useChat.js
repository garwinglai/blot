"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import useSWR from "swr";
import { parseSSEStream } from "@/lib/utils";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing chat messages within a conversation
 * @param {string|null} conversationId - Active conversation ID
 */
export function useChat(conversationId) {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [error, setError] = useState(null);

  // Keep a ref to the current conversationId for use in callbacks
  const conversationIdRef = useRef(conversationId);
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  // Fetch existing messages when conversation changes
  const { data: conversationData, isLoading: isFetchingConversation } = useSWR(
    conversationId ? `/api/conversations/${conversationId}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  // Sync messages from fetched data
  useEffect(() => {
    if (conversationData?.messages) {
      setMessages(conversationData.messages);
    } else if (!conversationId) {
      // Only clear messages when there's no conversation selected
      setMessages([]);
    }
  }, [conversationData, conversationId]);

  const sendMessage = useCallback(
    async (content, mentions = { assets: [], brand: [], integrations: [] }, overrideConversationId = null) => {
      // Use override if provided (for new conversations), otherwise use current
      const activeConversationId = overrideConversationId || conversationIdRef.current;

      if (!activeConversationId || !content.trim()) {
        console.error("sendMessage: No conversation ID or empty content", { activeConversationId, content });
        return null;
      }

      // Add optimistic user message IMMEDIATELY (before any network call)
      const optimisticId = `optimistic-${Date.now()}`;
      const optimisticUserMessage = {
        id: optimisticId,
        role: "user",
        content,
        metadata: { mentions },
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUserMessage]);

      setIsLoading(true);
      setStreamingContent("");
      setError(null);

      try {
        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: activeConversationId,
            content,
            mentions,
          }),
        });

        if (!response.ok) {
          let errorMessage = "Failed to send message";
          try {
            const errorData = await response.json();
            errorMessage = errorData.message || errorData.error || errorMessage;
          } catch (_) {
            // Non-JSON or empty body
          }
          throw new Error(errorMessage);
        }

        const reader = response.body.getReader();
        let streamedContent = "";

        const result = await parseSSEStream(reader, {
          onUserMessage: (message) => {
            // Replace optimistic message with real one from server
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticId ? message : m))
            );
          },
          onChunk: (chunk) => {
            streamedContent += chunk;
            setStreamingContent(streamedContent);
          },
          onDone: (message) => {
            // Replace streaming content with final message
            setStreamingContent("");
            setMessages((prev) => [...prev, message]);
          },
        });

        return result;
      } catch (err) {
        console.error("sendMessage error:", err);
        setError(err.message);
        setStreamingContent("");
        // Remove optimistic message on error
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return {
    messages,
    conversationData,
    isLoading,
    isFetchingConversation,
    streamingContent,
    error,
    sendMessage,
    clearMessages,
    clearError,
  };
}
