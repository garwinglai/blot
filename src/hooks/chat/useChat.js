"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { parseSSEStream } from "@/lib/utils";
import { useStreamReveal } from "./useStreamReveal";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing chat messages within a conversation
 * @param {string|null} conversationId - Active conversation ID
 */
export function useChat(conversationId) {
  const [messages, setMessages] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingPromptForChoice, setStreamingPromptForChoice] = useState(null);
  const reveal = useStreamReveal();
  const [thinkingStep, setThinkingStep] = useState(null);
  const [thinkingContent, setThinkingContent] = useState("");
  const [pipelineSteps, setPipelineSteps] = useState([]);
  const [error, setError] = useState(null);
  const [activePlanId, setActivePlanId] = useState(null);
  const [streamingPlanData, setStreamingPlanData] = useState(null);
  const [intakeActive, setIntakeActive] = useState(false);
  const [intakeQuestions, setIntakeQuestions] = useState(null);
  const [intakeInitialAnswers, setIntakeInitialAnswers] = useState(null);
  const [intakeSuggestedAnswers, setIntakeSuggestedAnswers] = useState(null);
  const [intakeCancelled, setIntakeCancelled] = useState(false);
  const [intakePaused, setIntakePaused] = useState(null); // { step, answers, questions }
  const [intakeResumeStep, setIntakeResumeStep] = useState(null);
  const [latestPlanMessageId, setLatestPlanMessageId] = useState(null);
  const [planRevising, setPlanRevising] = useState(false);
  const [intakeDrafting, setIntakeDrafting] = useState(false);
  const intakeDraftingRef = useRef(false);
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
    intakeDraftingRef.current = intakeDrafting;
  }, [intakeDrafting]);
  useEffect(() => {
    intakeCancelledRef.current = intakeCancelled;
  }, [intakeCancelled]);
  useEffect(() => {
    intakeQuestionsRef.current = intakeQuestions;
  }, [intakeQuestions]);
  const intakePausedRef = useRef(false);
  useEffect(() => {
    intakePausedRef.current = !!intakePaused;
  }, [intakePaused]);

  // Track intake progress for auto-persist when user navigates away mid-wizard
  const intakeActiveRef = useRef(false);
  useEffect(() => { intakeActiveRef.current = intakeActive; }, [intakeActive]);
  const intakeProgressRef = useRef(null); // { step, answers }
  const autoSaveConvIdRef = useRef(null);

  // Track whether a send is in-flight (ref so it's synchronous)
  const activeSendRef = useRef(false);
  const abortControllerRef = useRef(null);

  // Reset streaming/thinking state when conversation changes
  useEffect(() => {
    const prevConvId = autoSaveConvIdRef.current;
    const isSwitch = prevConvId && prevConvId !== conversationId;

    // Auto-persist intake progress when navigating away mid-wizard
    if (isSwitch && intakeActiveRef.current && intakeProgressRef.current) {
      fetch(`/api/conversations/${prevConvId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          metadata: { intake_paused: { ...intakeProgressRef.current, auto: true } },
        }),
      }).catch(() => {});
    }
    intakeProgressRef.current = null;

    if (!conversationId || isSwitch) {
      // Evict SWR cache for the conversation we're leaving so navigating
      // back always fetches fresh data (the server may have finished
      // processing a response while the user was away)
      if (prevConvId) {
        globalMutate(`/api/conversations/${prevConvId}`, undefined, { revalidate: false });
      }

      // Abort any in-flight SSE stream so old callbacks stop writing state
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      activeSendRef.current = false;

      // Reset ALL per-conversation state — always clear messages on switch
      // so stale messages from the previous conversation don't block SWR sync
      setMessages([]);
      reveal.reset();
      setIsLoading(false);
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setThinkingStep(null);
      setThinkingContent("");
      setPipelineSteps([]);
      setError(null);
      setActivePlanId(null);
      setPlanRevising(false);
      setLatestPlanMessageId(null);

      // Intake state
      setIntakeActive(false);
      setIntakeDrafting(false);
      setIntakeQuestions(null);
      setIntakeInitialAnswers(null);
      setIntakeSuggestedAnswers(null);
      setIntakeCancelled(false);
      setIntakePaused(null);
      setIntakeResumeStep(null);

      // Clear stale refs so they don't leak into the next conversation
      intakeCancelledRef.current = false;
      intakePausedRef.current = false;
      intakeActiveRef.current = false;
      lastIntakeQuestionsRef.current = null;
      lastIntakeAnswersRef.current = null;
    }
    autoSaveConvIdRef.current = conversationId;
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
    const isConversationSwitch = lastSyncedConvIdRef.current !== conversationId;

    if (activeSendRef.current) {
      // Still update the ref during active sends so post-send revalidation
      // doesn't treat this as a conversation switch
      lastSyncedConvIdRef.current = conversationId;
      return;
    }
    if (!conversationData?.messages) {
      // Don't update lastSyncedConvIdRef yet — we haven't processed data for
      // this conversation. isConversationSwitch must stay true until data arrives
      // so the overwrite path fires instead of the stale length-check path.
      if (!conversationId) {
        setMessages([]);
        lastSyncedConvIdRef.current = conversationId;
      }
      return;
    }
    // Now we have data — safe to update the ref
    lastSyncedConvIdRef.current = conversationId;
    // When switching conversations, always overwrite
    if (isConversationSwitch) {
      setMessages(conversationData.messages);
      // Restore active plan from conversation metadata
      const metaPlanId = conversationData.conversation?.metadata?.active_plan_id;
      if (metaPlanId) setActivePlanId(metaPlanId);
      else setActivePlanId(null);
      // Restore latest plan message ID
      let foundLatestPlan = null;
      for (let i = conversationData.messages.length - 1; i >= 0; i--) {
        const m = conversationData.messages[i];
        if (m.metadata?.plan_id && m.metadata?.plan_data
            && m.metadata?.prompt_for_choice?.type !== "intake_questions") {
          foundLatestPlan = m.id;
          break;
        }
      }
      setLatestPlanMessageId(foundLatestPlan);
      // Path C dead-letter: under ?s=1, ignore Path A intake artifacts.
      // The plan locks "intake_state from earlier turns is dead-letter; we don't
      // migrate." Without this guard, a Path A intake message from before the
      // user flipped the URL flag would re-mount the wizard inside Path C.
      const strategistRoute = typeof window !== "undefined"
        && new URLSearchParams(window.location.search).get("s") === "1";
      if (strategistRoute) {
        setIntakeActive(false);
        setIntakeQuestions(null);
        setIntakePaused(null);
        return;
      }
      // Restore paused intake state from conversation metadata
      const persistedPause = conversationData.conversation?.metadata?.intake_paused;
      if (persistedPause) {
        const intakeMsg = conversationData.messages?.find(
          (m) => m.metadata?.prompt_for_choice?.type === "intake_questions"
        );
        if (intakeMsg) {
          if (persistedPause.auto) {
            // Auto-paused (user navigated away mid-wizard) — resume immediately
            setIntakeActive(true);
            setIntakeQuestions(intakeMsg.metadata.prompt_for_choice);
            setIntakeInitialAnswers(persistedPause.answers || {});
            setIntakeResumeStep(persistedPause.step ?? 0);
            if (intakeMsg.metadata.prompt_for_choice._extracted) {
              setIntakeSuggestedAnswers(intakeMsg.metadata.prompt_for_choice._extracted);
            }
            fetch(`/api/conversations/${conversationId}/clear-intake-pause`, { method: "POST" }).catch(() => {});
          } else {
            // User-initiated pause (chat about) — show "Continue campaign plan" button
            setIntakePaused({
              step: persistedPause.step,
              answers: persistedPause.answers,
              questions: intakeMsg.metadata.prompt_for_choice,
            });
            setIntakeActive(false);
            setIntakeQuestions(null);
          }
        }
      } else if (!intakePausedRef.current) {
        // Restore active intake — scan all messages (intake msg may not be last
        // if user paused to chat about a question and then resumed)
        const intakeMsg = [...(conversationData.messages || [])].reverse().find(
          (m) => m.metadata?.prompt_for_choice?.type === "intake_questions"
        );
        // Only restore if no plan was submitted or intake was cancelled after the intake message
        const intakeMsgIdx = intakeMsg ? conversationData.messages.indexOf(intakeMsg) : -1;
        const intakeClosedAfter = intakeMsgIdx >= 0 && conversationData.messages.slice(intakeMsgIdx + 1).some(
          (m) => (m.metadata?.plan_id && m.metadata?.plan_data) || m.metadata?.intakeCancel
        );
        if (intakeMsg && !intakeClosedAfter) {
          setIntakeActive(true);
          setIntakeQuestions(intakeMsg.metadata.prompt_for_choice);
          if (intakeMsg.metadata.prompt_for_choice._extracted) {
            setIntakeSuggestedAnswers(intakeMsg.metadata.prompt_for_choice._extracted);
          }
        } else {
          setIntakeActive(false);
          setIntakeQuestions(null);
        }
        // Populate refs so reviseIntake works after page refresh
        if (intakeMsg && intakeClosedAfter) {
          lastIntakeQuestionsRef.current = intakeMsg.metadata.prompt_for_choice;
          const savedAnswers = conversationData.conversation?.metadata?.intake_state?.answers;
          if (savedAnswers) lastIntakeAnswersRef.current = savedAnswers;
        }
      }
      return;
    }
    // Same conv: don't overwrite if we have fresher data (just got from stream)
    if (messagesRef.current.length > conversationData.messages.length) return;
    setMessages(conversationData.messages);
    // Re-scan for latest plan message so the ID matches server-assigned UUIDs
    // (streaming uses temp- IDs that get replaced on revalidation)
    let syncedLatestPlan = null;
    for (let i = conversationData.messages.length - 1; i >= 0; i--) {
      const m = conversationData.messages[i];
      if (m.metadata?.plan_id && m.metadata?.plan_data
          && m.metadata?.prompt_for_choice?.type !== "intake_questions") {
        syncedLatestPlan = m.id;
        break;
      }
    }
    if (syncedLatestPlan) setLatestPlanMessageId(syncedLatestPlan);
    // Path C dead-letter (mirrors the switch-load branch above): under
    // ?s=1, never re-mount Path A intake from message history.
    const strategistRoute = typeof window !== "undefined"
      && new URLSearchParams(window.location.search).get("s") === "1";
    if (strategistRoute) return;
    // Restore intake state when data arrives (handles reload where isConversationSwitch
    // was consumed before SWR data was ready)
    const persistedPause = conversationData.conversation?.metadata?.intake_paused;
    if (persistedPause && !intakePausedRef.current) {
      const intakeMsg = conversationData.messages?.find(
        (m) => m.metadata?.prompt_for_choice?.type === "intake_questions"
      );
      if (intakeMsg) {
        if (persistedPause.auto) {
          setIntakeActive(true);
          setIntakeQuestions(intakeMsg.metadata.prompt_for_choice);
          setIntakeInitialAnswers(persistedPause.answers || {});
          setIntakeResumeStep(persistedPause.step ?? 0);
          if (intakeMsg.metadata.prompt_for_choice._extracted) {
            setIntakeSuggestedAnswers(intakeMsg.metadata.prompt_for_choice._extracted);
          }
          fetch(`/api/conversations/${conversationId}/clear-intake-pause`, { method: "POST" }).catch(() => {});
        } else {
          setIntakePaused({
            step: persistedPause.step,
            answers: persistedPause.answers,
            questions: intakeMsg.metadata.prompt_for_choice,
          });
        }
      }
    } else if (!intakePausedRef.current && !intakeActive && !intakeCancelledRef.current) {
      // Scan all messages for intake (not just last — may have chat-about msgs after it)
      const intakeMsg = [...(conversationData.messages || [])].reverse().find(
        (m) => m.metadata?.prompt_for_choice?.type === "intake_questions"
      );
      const intakeMsgIdx = intakeMsg ? conversationData.messages.indexOf(intakeMsg) : -1;
      const intakeClosedAfter = intakeMsgIdx >= 0 && conversationData.messages.slice(intakeMsgIdx + 1).some(
        (m) => (m.metadata?.plan_id && m.metadata?.plan_data) || m.metadata?.intakeCancel
      );
      if (intakeMsg && !intakeClosedAfter) {
        setIntakeActive(true);
        setIntakeQuestions(intakeMsg.metadata.prompt_for_choice);
        if (intakeMsg.metadata.prompt_for_choice._extracted) {
          setIntakeSuggestedAnswers(intakeMsg.metadata.prompt_for_choice._extracted);
        }
      }
      // Populate refs so reviseIntake works after page refresh
      if (intakeMsg && intakeClosedAfter) {
        lastIntakeQuestionsRef.current = intakeMsg.metadata.prompt_for_choice;
        const savedAnswers = conversationData.conversation?.metadata?.intake_state?.answers;
        if (savedAnswers) lastIntakeAnswersRef.current = savedAnswers;
      }
    }
  }, [conversationData, conversationId]);

  const sendMessage = useCallback(
    async (content, mentions = { assets: [], brand: [], integrations: [] }, overrideConversationId = null, model = null, aspectRatio = null, layoutId = null, images = [], _agentType = null, extraMetadata = null, extraBody = null) => {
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
      reveal.reset();
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setThinkingStep(null);
      setThinkingContent("");
      setPipelineSteps([]);
      setError(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        // Forward the ?s=1 URL param from the browser to the API so the server
        // can branch onto Path C. The fetch URL is independent of
        // window.location, so we reconstruct the relevant query manually.
        const stratParam =
          typeof window !== "undefined"
            ? new URLSearchParams(window.location.search).get("s")
            : null;
        const streamUrl =
          stratParam === "1" ? "/api/chat/stream?s=1" : "/api/chat/stream";

        const response = await fetch(streamUrl, {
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
            ...(images?.length > 0 &&
              (typeof images[0] === "object" && images[0]?.url
                ? { productImages: images }
                : { imageUrls: images })),
            ...(extraMetadata && { extraMetadata }),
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
        let pendingIntakeRef = null; // Buffer intake data from onPromptForChoice for use in onDone

        // Guard: skip all state writes if the user navigated away from this conversation
        const isStale = () => conversationIdRef.current !== activeConversationId;

        const result = await parseSSEStream(reader, {
          onUserMessage: (message) => {
            if (isStale()) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticId ? message : m))
            );
          },
          onThinking: (step) => {
            if (isStale()) return;
            setThinkingStep(step);
            setThinkingContent("");
          },
          onThinkingDelta: (delta) => {
            if (isStale()) return;
            setThinkingContent((prev) => prev + delta);
          },
          onPipelinePlan: (steps) => {
            if (isStale()) return;
            setThinkingContent(""); // Hide thinking text box when checklist appears
            setPipelineSteps(steps.map((s) => ({ label: s.label, status: s.status || "pending" })));
          },
          onPipelineStep: ({ stepIndex, totalSteps, label, status }) => {
            if (isStale()) return;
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
            if (isStale()) return;
            setThinkingContent("");
            setThinkingStep(null);
          },
          onPlanDocument: (data) => {
            if (isStale()) return;
            if (data?.plan_id) {
              setActivePlanId(data.plan_id);
              setStreamingPlanData(data);
            }
          },
          onPromptForChoice: (data) => {
            if (isStale()) return;
            if (data?.type === "intake_questions") {
              // Buffer intake data for onDone — don't set streamingPromptForChoice
              // so the thinking indicator stays visible until text starts streaming.
              pendingIntakeRef = data;
              if (data._extracted) {
                setIntakeSuggestedAnswers(data._extracted);
              }
            } else {
              setStreamingPromptForChoice(data);
            }
          },
          onChunk: (chunk) => {
            if (isStale()) return;
            if (!streamedContent) {
              setThinkingStep(null);
              setThinkingContent("");
            }
            streamedContent += chunk;
            reveal.setTarget(streamedContent);
          },
          onDone: (message) => {
            if (isStale()) return;
            setThinkingStep(null);
            setThinkingContent("");
            setPipelineSteps([]);
            // Clear streaming text BEFORE adding final message — React 18 batches
            // both state updates into one render, so the streaming ghost
            // disappears and the final message appears atomically (no blink)
            reveal.reset();
            setStreamingPromptForChoice(null);
            setStreamingPlanData(null);
            // Merge buffered intake data into message metadata so ChatMessage's
            // render condition (prompt_for_choice.type === "intake_questions") is met.
            // prompt_for_choice arrives as a separate SSE event before done.
            if (pendingIntakeRef && !message.metadata?.prompt_for_choice) {
              message = {
                ...message,
                metadata: { ...(message.metadata || {}), prompt_for_choice: pendingIntakeRef },
              };
            }
            setMessages((prev) => [...prev, message]);
            // Track latest plan message for PlanCard display
            if (message.metadata?.plan_id && message.metadata?.plan_data
                && message.metadata?.prompt_for_choice?.type !== "intake_questions") {
              setLatestPlanMessageId(message.id);
              setPlanRevising(false);
              setIntakeDrafting(false);
              setIntakeActive(false);
            }
            // If we were drafting a plan but the response has no plan (tool error),
            // clear drafting state so the user can chat again
            if (intakeDraftingRef.current && !message.metadata?.plan_id
                && message.metadata?.prompt_for_choice?.type !== "intake_questions") {
              setIntakeDrafting(false);
              setIntakeActive(false);
            }
            // Activate intake from done message or buffered prompt_for_choice data
            const intakeData = message.metadata?.prompt_for_choice?.type === "intake_questions"
              ? message.metadata.prompt_for_choice
              : pendingIntakeRef;
            if (intakeData && !intakeCancelledRef.current && !intakePausedRef.current) {
              setIntakeActive(true);
              setIntakeQuestions(intakeData);
              if (intakeData._extracted) {
                setIntakeSuggestedAnswers(intakeData._extracted);
              }
            }
            pendingIntakeRef = null;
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
        // If the user navigated away, the abort is expected — don't touch state
        const stale = conversationIdRef.current !== activeConversationId;
        if (stale) return null;

        if (!isAbort) {
          console.error("sendMessage error:", err);
          setError(err.message);
        }
        setThinkingStep(null);
        setThinkingContent("");
        setPipelineSteps([]);
        reveal.reset();
        setStreamingPromptForChoice(null);
        setStreamingPlanData(null);
        setIntakeActive(false);
        setIntakeDrafting(false);
        setIntakeQuestions(null);
        setIntakeInitialAnswers(null);
        setIntakePaused(null);
        setIntakeResumeStep(null);
        if (!isAbort) {
          setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        }
        // Re-throw usage cap errors so the parent can show the modal
        if (err.type === "daily_limit_reached") throw err;
        return null;
      } finally {
        // Only clean up refs/loading if this send still owns the current conversation
        if (conversationIdRef.current === activeConversationId) {
          abortControllerRef.current = null;
          activeSendRef.current = false;
          setIsLoading(false);
        }
      }
    },
    []
  );

  const submitIntakeAnswers = useCallback(
    (answers) => {
      lastIntakeAnswersRef.current = answers;
      lastIntakeQuestionsRef.current = intakeQuestionsRef.current;
      setIntakeDrafting(true);
      setIntakeQuestions(null);
      setIntakeInitialAnswers(null);
      setIntakePaused(null);
      setIntakeResumeStep(null);

      // Pass selected image URLs so they appear in message metadata for ChatImageRow
      const imageUrls = answers.products?.selectedImages?.map((i) => i.url).filter(Boolean) || [];

      return sendMessage(
        "Draft my campaign plan",
        undefined, undefined, undefined, undefined, undefined,
        imageUrls, null, { _hidden: true },
        { intakeBulkAnswers: answers }
      );
    },
    [sendMessage]
  );

  const reviseIntake = useCallback(() => {
    if (!lastIntakeQuestionsRef.current) return;
    setPlanRevising(true);
    setIntakeActive(true);
    setIntakeQuestions(lastIntakeQuestionsRef.current);
    setIntakeInitialAnswers(lastIntakeAnswersRef.current || {});
  }, []);

  const cancelIntake = useCallback(() => {
    setIntakeActive(false);
    setIntakeQuestions(null);
    setIntakeInitialAnswers(null);
    setIntakeCancelled(true);
    setIntakePaused(null);
    setIntakeResumeStep(null);
    const convId = conversationIdRef.current;
    if (convId) {
      fetch(`/api/conversations/${convId}/cancel-intake`, { method: "POST" })
        .then((r) => r.json())
        .then(({ userMessage, assistantMessage }) => {
          if (userMessage && assistantMessage) {
            setMessages((prev) => [...prev, userMessage, assistantMessage]);
          }
        })
        .catch(() => {});
    }
  }, []);

  const pauseIntakeForChat = useCallback(
    (stepKey, stepIndex, answers, questionData) => {
      // Save intake state so we can resume later
      setIntakePaused({
        step: stepIndex,
        answers,
        questions: intakeQuestionsRef.current,
      });
      setIntakeActive(false);

      const questionLabel = questionData?.question || stepKey.replace(/_/g, " ");
      return sendMessage(
        "Chat more about this",
        undefined, undefined, undefined, undefined, undefined,
        [], null, undefined,
        { intakeChatAbout: { key: stepKey, question: questionLabel, questionData, step: stepIndex, answers } }
      );
    },
    [sendMessage]
  );

  const resumeIntake = useCallback(() => {
    if (!intakePaused) return;
    setIntakeResumeStep(intakePaused.step);
    setIntakeActive(true);
    setIntakeQuestions(intakePaused.questions);
    setIntakeInitialAnswers(intakePaused.answers);
    setIntakePaused(null);
    // Clear persisted paused state from DB (fire-and-forget)
    const convId = conversationIdRef.current;
    if (convId) {
      fetch(`/api/conversations/${convId}/clear-intake-pause`, { method: "POST" }).catch(() => {});
    }
  }, [intakePaused]);

  const updateMessagePlanData = useCallback((planId, newPlanData) => {
    const patchMessages = (msgs) => {
      const updated = [...msgs];
      for (let i = updated.length - 1; i >= 0; i--) {
        if (updated[i].metadata?.plan_id === planId && updated[i].metadata?.plan_data) {
          updated[i] = {
            ...updated[i],
            metadata: { ...updated[i].metadata, plan_data: newPlanData },
          };
          break;
        }
      }
      return updated;
    };
    setMessages(patchMessages);
    // Sync to SWR cache so revalidation doesn't overwrite with stale message data
    mutate(
      (prev) => prev?.messages ? { ...prev, messages: patchMessages(prev.messages) } : prev,
      { revalidate: false },
    );
  }, [mutate]);

  const trackIntakeProgress = useCallback((step, answers) => {
    intakeProgressRef.current = { step, answers };
  }, []);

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
    streamingContent: reveal.displayed,
    streamingPromptForChoice,
    streamingPlanData,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    activePlanId,
    intakeActive,
    intakeDrafting,
    intakeQuestions,
    intakeInitialAnswers,
    intakeSuggestedAnswers,
    intakeCancelled,
    intakePaused,
    intakeResumeStep,
    sendMessage,
    submitIntakeAnswers,
    reviseIntake,
    cancelIntake,
    pauseIntakeForChat,
    resumeIntake,
    trackIntakeProgress,
    clearMessages,
    clearError,
    refetchMessages,
    latestPlanMessageId,
    planRevising,
    updateMessagePlanData,
  };
}
