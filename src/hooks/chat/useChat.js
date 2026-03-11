"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import useSWR from "swr";
import { parseSSEStream } from "@/lib/utils";
import { useTypewriterBuffer } from "./useTypewriterBuffer";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing chat messages within a conversation
 * @param {string|null} conversationId - Active conversation ID
 */
export function useChat(conversationId) {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingPromptForChoice, setStreamingPromptForChoice] = useState(null);
  const typewriter = useTypewriterBuffer();
  const [thinkingStep, setThinkingStep] = useState(null);
  const [thinkingContent, setThinkingContent] = useState("");
  const [pipelineSteps, setPipelineSteps] = useState([]);
  const [error, setError] = useState(null);
  const [activePlanId, setActivePlanId] = useState(null);
  const [streamingPlanData, setStreamingPlanData] = useState(null);
  const [lastImageResult, setLastImageResult] = useState(null);
  const [intakeActive, setIntakeActive] = useState(false);
  const [intakeQuestions, setIntakeQuestions] = useState(null);
  const [intakeInitialAnswers, setIntakeInitialAnswers] = useState(null);
  const [intakeCancelled, setIntakeCancelled] = useState(false);
  const intakeCancelledRef = useRef(false);
  const lastIntakeQuestionsRef = useRef(null);
  const lastIntakeAnswersRef = useRef(null);
  const intakeQuestionsRef = useRef(null);

  // Keep a ref to the current conversationId for use in callbacks
  const conversationIdRef = useRef(conversationId);
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);
  useEffect(() => {
    intakeCancelledRef.current = intakeCancelled;
  }, [intakeCancelled]);
  useEffect(() => {
    intakeQuestionsRef.current = intakeQuestions;
  }, [intakeQuestions]);

  // Track whether a send is in-flight (ref so it's synchronous)
  const activeSendRef = useRef(false);
  const abortControllerRef = useRef(null);

  // Reset streaming/thinking state when conversation is cleared (e.g. user clicks Home)
  useEffect(() => {
    if (!conversationId) {
      abortControllerRef.current?.abort();
      setMessages([]);
      typewriter.reset();
      setStreamingPromptForChoice(null);
      setThinkingStep(null);
      setThinkingContent("");
      setPipelineSteps([]);
      setError(null);
      setActivePlanId(null);
      setStreamingPlanData(null);
      setLastImageResult(null);
      setIntakeActive(false);
      setIntakeQuestions(null);
      setIntakeInitialAnswers(null);
      setIntakeCancelled(false);
    }
  }, [conversationId]);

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
    // Track conversation ID even during active sends so post-send revalidation
    // doesn't treat this as a conversation switch and overwrite streamed messages
    const isConversationSwitch = lastSyncedConvIdRef.current !== conversationId;
    if (conversationId) lastSyncedConvIdRef.current = conversationId;

    if (activeSendRef.current) return;
    if (!conversationData?.messages) {
      if (!conversationId) setMessages([]);
      return;
    }
    // When switching conversations, always overwrite
    if (isConversationSwitch) {
      setMessages(conversationData.messages);
      // Restore active plan from conversation metadata
      const metaPlanId = conversationData.conversation?.metadata?.active_plan_id;
      if (metaPlanId) setActivePlanId(metaPlanId);
      else setActivePlanId(null);
      // Restore intake state from last message
      const lastMsg = conversationData.messages?.[conversationData.messages.length - 1];
      if (lastMsg?.metadata?.prompt_for_choice?.type === "intake_questions") {
        setIntakeActive(true);
        setIntakeQuestions(lastMsg.metadata.prompt_for_choice);
      } else {
        setIntakeActive(false);
        setIntakeQuestions(null);
      }
      return;
    }
    // Same conv: don't overwrite if we have fresher data (just got from stream)
    if (messagesRef.current.length > conversationData.messages.length) return;
    setMessages(conversationData.messages);
  }, [conversationData, conversationId]);

  const sendMessage = useCallback(
    async (content, mentions = { assets: [], brand: [], integrations: [] }, overrideConversationId = null, model = null, aspectRatio = null, layoutId = null, images = [], agentType = null, extraMetadata = null, extraBody = null) => {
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
      const imageUrlsForMeta = Array.isArray(images) && images.length > 0
        ? images.map((img) => (typeof img === "string" ? img : img?.url)).filter(Boolean)
        : [];
      const optimisticUserMessage = {
        id: optimisticId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrlsForMeta?.length > 0 && { image_urls: imageUrlsForMeta }), ...extraMetadata },
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUserMessage]);

      setIsLoading(true);
      typewriter.reset();
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setLastImageResult(null);
      setThinkingStep(null);
      setThinkingContent("");
      setPipelineSteps([]);
      setError(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const response = await fetch("/api/chat/stream", {
          signal: controller.signal,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: activeConversationId,
            content,
            mentions,
            ...(model && { model }),
            ...(aspectRatio && { aspectRatio }),
            ...(layoutId && { layoutId }),
            ...(agentType && { agentType }),
            ...(images?.length > 0 &&
              (typeof images[0] === "object" && images[0]?.url
                ? { productImages: images }
                : { imageUrls: images })),
            ...extraBody,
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
          onThinkingDone: () => {
            setThinkingContent("");
            setThinkingStep(null);
          },
          onPlanDocument: (data) => {
            if (data?.plan_id) {
              setActivePlanId(data.plan_id);
              setStreamingPlanData(data);
            }
          },
          onPlanDocumentUpdate: (data) => {
            if (data?.plan_id) setActivePlanId(data.plan_id);
          },
          onPromptForChoice: (data) => {
            setStreamingPromptForChoice(data);
          },
          onImageResult: (data) => {
            if (data?.url) setLastImageResult(data);
          },
          onChunk: (chunk) => {
            if (!streamedContent) {
              setThinkingStep(null);
              setThinkingContent("");
              // Don't clear pipelineSteps on first chunk — keep "Preparing review" loading until onDone (ApprovalCard shown)
            }
            streamedContent += chunk;
            typewriter.pushChunk(streamedContent);
          },
          onDone: (message) => {
            setThinkingStep(null);
            setThinkingContent("");
            setPipelineSteps([]);
            // Flush remaining buffered text, then clear after one frame so the
            // transition from streaming→final message is seamless
            typewriter.flush();
            setStreamingPromptForChoice(null);
            setStreamingPlanData(null);
            // Note: don't clear lastImageResult here — consumer may still need it
            setMessages((prev) => [...prev, message]);
            // Detect intake questions in done message (skip if user just cancelled)
            if (message.metadata?.prompt_for_choice?.type === "intake_questions" && !intakeCancelledRef.current) {
              setIntakeActive(true);
              setIntakeQuestions(message.metadata.prompt_for_choice);
            }
            // Reset typewriter after the flush render commits
            requestAnimationFrame(() => typewriter.reset());
            // Optimistically update SWR cache so sync effect doesn't overwrite with stale data
            mutate(
              (prev) =>
                prev
                  ? { ...prev, messages: [...(prev.messages || []), message] }
                  : prev,
              { revalidate: false }
            );
            // Revalidate to fetch updated conversation metadata (e.g. hasNoImages, hasProductImages)
            mutate();
          },
        });

        return result;
      } catch (err) {
        const isAbort = err.name === "AbortError";
        if (!isAbort) {
          console.error("sendMessage error:", err);
          setError(err.message);
        }
        setThinkingStep(null);
        setThinkingContent("");
        setPipelineSteps([]);
        typewriter.reset();
        setStreamingPromptForChoice(null);
        setStreamingPlanData(null);
        setLastImageResult(null);
        setIntakeActive(false);
        setIntakeQuestions(null);
        setIntakeInitialAnswers(null);
        if (!isAbort) {
          setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        }
        // Re-throw usage cap errors so the parent can show the modal
        if (err.type === "daily_limit_reached") throw err;
        return null;
      } finally {
        abortControllerRef.current = null;
        activeSendRef.current = false;
        setIsLoading(false);
      }
    },
    []
  );

  const submitIntakeAnswers = useCallback(
    (answers) => {
      lastIntakeAnswersRef.current = answers;
      lastIntakeQuestionsRef.current = intakeQuestionsRef.current;
      setIntakeActive(false);
      setIntakeQuestions(null);
      setIntakeInitialAnswers(null);

      const deferredKeys = Object.entries(answers)
        .filter(([_, a]) => a?.deferred)
        .map(([key]) => key);

      if (deferredKeys.length > 0) {
        const concreteAnswers = Object.fromEntries(
          Object.entries(answers).filter(([_, a]) => !a?.deferred)
        );
        return sendMessage(
          `Let's discuss my campaign plan. I need help deciding on: ${deferredKeys.map(k => k.replace(/_/g, " ")).join(", ")}.`,
          undefined, undefined, undefined, undefined, undefined,
          [], "plan", undefined,
          { intakeDeferredAnswers: { concrete: concreteAnswers, deferred: deferredKeys } }
        );
      }

      return sendMessage(
        "Draft my campaign plan",
        undefined, undefined, undefined, undefined, undefined,
        [], "plan", undefined,
        { intakeBulkAnswers: answers }
      );
    },
    [sendMessage]
  );

  const reviseIntake = useCallback(() => {
    if (!lastIntakeQuestionsRef.current) return;
    setIntakeActive(true);
    setIntakeQuestions(lastIntakeQuestionsRef.current);
    setIntakeInitialAnswers(lastIntakeAnswersRef.current || {});
  }, []);

  const cancelIntake = useCallback(() => {
    setIntakeActive(false);
    setIntakeQuestions(null);
    setIntakeInitialAnswers(null);
    setIntakeCancelled(true);
    if (conversationIdRef.current) {
      sendMessage(
        "Cancel the campaign planning.",
        undefined, undefined, undefined, undefined, undefined,
        [], "plan", undefined, { intakeCancel: true }
      );
    }
  }, [sendMessage]);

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
    streamingContent: typewriter.displayed,
    streamingPromptForChoice,
    streamingPlanData,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    activePlanId,
    lastImageResult,
    intakeActive,
    intakeQuestions,
    intakeInitialAnswers,
    intakeCancelled,
    sendMessage,
    submitIntakeAnswers,
    reviseIntake,
    cancelIntake,
    clearMessages,
    clearError,
    refetchMessages,
  };
}
