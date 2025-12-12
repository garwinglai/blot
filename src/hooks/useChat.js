"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing chat messages within a conversation
 * @param {string|null} conversationId - Active conversation ID
 */
export default function useChat(conversationId) {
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
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to send message");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let streamedContent = "";
        let userMessage = null;
        let assistantMessage = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const text = decoder.decode(value);
          const lines = text.split("\n");

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const data = JSON.parse(line.slice(6));

                if (data.type === "user_message") {
                  userMessage = data.message;
                  // Replace optimistic message with real one from server
                  setMessages((prev) =>
                    prev.map((m) => (m.id === optimisticId ? userMessage : m))
                  );
                } else if (data.type === "chunk") {
                  streamedContent += data.content;
                  setStreamingContent(streamedContent);
                } else if (data.type === "done") {
                  assistantMessage = data.message;
                  // Replace streaming content with final message
                  setStreamingContent("");
                  setMessages((prev) => [...prev, assistantMessage]);
                } else if (data.type === "error") {
                  throw new Error(data.error);
                }
              } catch (parseError) {
                // Ignore parse errors for incomplete JSON
                if (line.slice(6).trim()) {
                  console.warn("Failed to parse SSE data:", line.slice(6));
                }
              }
            }
          }
        }

        return { userMessage, assistantMessage };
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

  return {
    messages,
    isLoading,
    isFetchingConversation,
    streamingContent,
    error,
    sendMessage,
    clearMessages,
  };
}
