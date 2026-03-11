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
  const [thinkingStep, setThinkingStep] = useState(null);
  const [thinkingContent, setThinkingContent] = useState("");
  const [pipelineSteps, setPipelineSteps] = useState([]);
  const [error, setError] = useState(null);

  // Keep a ref to the current conversationId for use in callbacks
  const conversationIdRef = useRef(conversationId);
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  // Track whether a send is in-flight (ref so it's synchronous)
  const activeSendRef = useRef(false);

  // Fetch existing messages when conversation changes
  const { data: conversationData, isLoading: isFetchingConversation, mutate } = useSWR(
    conversationId ? `/api/conversations/${conversationId}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  // Sync messages from fetched data — skip during/after active send to avoid
  // overwriting optimistic/streamed messages with stale server data
  const messagesRef = useRef(messages);
  const lastSyncedConvIdRef = useRef(null);
  messagesRef.current = messages;
  useEffect(() => {
    if (activeSendRef.current) return;
    if (!conversationData?.messages) {
      if (!conversationId) setMessages([]);
      return;
    }
    const isConversationSwitch = lastSyncedConvIdRef.current !== conversationId;
    lastSyncedConvIdRef.current = conversationId;
    // When switching conversations, always overwrite
    if (isConversationSwitch) {
      setMessages(conversationData.messages);
      return;
    }
    // Same conv: don't overwrite if we have fresher data (just got from stream)
    if (messagesRef.current.length > conversationData.messages.length) return;
    setMessages(conversationData.messages);
  }, [conversationData, conversationId]);

  const sendMessage = useCallback(
    async (content, mentions = { assets: [], brand: [], integrations: [] }, overrideConversationId = null, model = null, aspectRatio = null, layoutId = null, imageUrls = []) => {
      // Use override if provided (for new conversations), otherwise use current
      const activeConversationId = overrideConversationId || conversationIdRef.current;

      if (!activeConversationId || !content.trim()) {
        console.error("sendMessage: No conversation ID or empty content", { activeConversationId, content });
        return null;
      }

      // Guard SWR sync from overwriting our optimistic messages
      activeSendRef.current = true;

      // Add optimistic user message IMMEDIATELY (before any network call)
      const optimisticId = `optimistic-${Date.now()}`;
      const optimisticUserMessage = {
        id: optimisticId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrls?.length > 0 && { image_urls: imageUrls }) },
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUserMessage]);

      setIsLoading(true);
      setStreamingContent("");
      setThinkingStep(null);
      setThinkingContent("");
      setPipelineSteps([]);
      setError(null);

      try {
        const response = await fetch("/api/chat/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: activeConversationId,
            content,
            mentions,
            ...(model && { model }),
            ...(aspectRatio && { aspectRatio }),
            ...(layoutId && { layoutId }),
            ...(imageUrls?.length > 0 && { imageUrls }),
          }),
        });

        if (!response.ok) {
          let errorMessage = "Failed to send message";
          let errorType = null;
          let errorData = {};
          try {
            errorData = await response.json();
            errorMessage = errorData.message || errorData.error || errorMessage;
            errorType = errorData.error;
          } catch (_) {
            // Non-JSON or empty body
          }
          const err = new Error(errorMessage);
          if (errorType === "daily_limit_reached") {
            err.type = "daily_limit_reached";
            err.used = errorData.used;
            err.cap = errorData.cap;
            err.plan = errorData.plan;
          }
          throw err;
        }

        const reader = response.body.getReader();
        let streamedContent = "";

        const result = await parseSSEStream(reader, {
          onUserMessage: (message) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticId ? message : m))
            );
          },
          onThinking: (step) => {
            setThinkingStep(step);
            setThinkingContent(""); // Clear dialogue when moving to new phase (e.g. tool call) — show only main indicator
          },
          onThinkingDelta: (delta) => {
            setThinkingContent((prev) => prev + delta);
          },
          onPipelinePlan: (steps) => {
            setThinkingContent(""); // Hide thinking text box when checklist appears
            setPipelineSteps(steps.map((s) => ({ label: s.label, status: s.status || "pending" })));
          },
          onPipelineStep: ({ stepIndex, totalSteps, label, status }) => {
            setPipelineSteps((prev) => {
              const updated = [...prev];
              while (updated.length < totalSteps) {
                updated.push({ label: `Step ${updated.length + 1}`, status: "pending" });
              }
              updated[stepIndex] = { label, status };
              return updated;
            });
          },
          onChunk: (chunk) => {
            if (!streamedContent) {
              setThinkingStep(null);
              setThinkingContent("");
              // Don't clear pipelineSteps on first chunk — keep "Preparing review" loading until onDone (ApprovalCard shown)
            }
            streamedContent += chunk;
            setStreamingContent(streamedContent);
          },
          onDone: (message) => {
            setThinkingStep(null);
            setThinkingContent("");
            setPipelineSteps([]);
            setStreamingContent("");
            setMessages((prev) => [...prev, message]);
            // Optimistically update SWR cache so sync effect doesn't overwrite with stale data
            mutate(
              (prev) =>
                prev
                  ? { ...prev, messages: [...(prev.messages || []), message] }
                  : prev,
              { revalidate: false }
            );
          },
        });

        return result;
      } catch (err) {
        console.error("sendMessage error:", err);
        setError(err.message);
        setThinkingStep(null);
        setThinkingContent("");
        setPipelineSteps([]);
        setStreamingContent("");
        // Remove optimistic message on error
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        // Re-throw usage cap errors so the parent can show the modal
        if (err.type === "daily_limit_reached") throw err;
        return null;
      } finally {
        activeSendRef.current = false;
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
  const refetchMessages = useCallback(() => mutate?.(), [mutate]);

  return {
    messages,
    conversationData,
    isLoading,
    isFetchingConversation,
    streamingContent,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    sendMessage,
    clearMessages,
    clearError,
    refetchMessages,
  };
}
