"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import { parseSSEStream } from "@/lib/utils";
import { useStreamReveal } from "./useStreamReveal";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for managing chat messages within a conversation
 * @param {string|null} conversationId - Active conversation ID
 */
export function useChat(conversationId) {
  // `messages` holds the recent window the server returns by default (newest
  // N). `olderMessages` holds earlier pages the user scrolls back to load.
  // The exposed list is the two concatenated, oldest-first. Keeping them
  // separate means all the streaming/optimistic/sync logic below can keep
  // operating on the window untouched — new turns are always in the window.
  const [messages, setMessages] = useState([]);
  const [olderMessages, setOlderMessages] = useState([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [streamingPromptForChoice, setStreamingPromptForChoice] = useState(null);
  // Destructured: `revealedContent` changes every animation frame, so the hook's
  // return object can never be a dep. `setRevealTarget` / `resetReveal` are
  // stable, which is what the effects and sendMessage below actually need.
  const {
    displayed: revealedContent,
    setTarget: setRevealTarget,
    reset: resetReveal,
  } = useStreamReveal();
  const [thinkingStep, setThinkingStep] = useState(null);
  const [thinkingContent, setThinkingContent] = useState("");
  // Pre-LLM acknowledgement chunk (separate from streamingContent so the
  // ThinkingIndicator stays visible BELOW the ack bubble until the LLM
  // actually starts streaming). See runStrategist.js → emitSSE({ type: "ack" }).
  const [ackContent, setAckContent] = useState("");
  const [pipelineSteps, setPipelineSteps] = useState([]);
  const [error, setError] = useState(null);
  const [activePlanId, setActivePlanId] = useState(null);
  const [streamingPlanData, setStreamingPlanData] = useState(null);
  // True between the plan_pending SSE event and either plan_document landing
  // or the stream ending. Drives the loading-skeleton variant of
  // CampaignLinkCard at the top of the streaming bubble so the user has an
  // anchor instead of a dead cursor while the plan articulator runs.
  const [streamingPlanPending, setStreamingPlanPending] = useState(false);
  const [latestPlanMessageId, setLatestPlanMessageId] = useState(null);
  const [planRevising, setPlanRevising] = useState(false);

  // Keep a ref to the current conversationId for use in async callbacks
  const conversationIdRef = useRef(conversationId);
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  // Track whether a send is in-flight (ref so it's synchronous)
  const activeSendRef = useRef(false);
  const abortControllerRef = useRef(null);
  // Distinguishes user-initiated Stop (keep partial as a real assistant
  // message) from conversation-switch abort (discard partial). Set by the
  // exposed `abort` callback below and cleared in the finally block.
  const userStopRef = useRef(false);

  // Reset streaming/thinking state when conversation changes.
  // Uses its own previous-id ref so the conv-to-conv switch case is detected
  // correctly — conversationIdRef above is updated by a sibling effect on the
  // same dep, so reading it here would always return the NEW value.
  const prevConvIdResetRef = useRef(null);
  useEffect(() => {
    const prevConvId = prevConvIdResetRef.current;
    const isSwitch = prevConvId && prevConvId !== conversationId;

    if (!conversationId || isSwitch) {
      // We intentionally DON'T evict the leaving conversation's SWR cache.
      // Keeping it warm lets a revisit paint its messages instantly from
      // cache; SWR revalidates on remount (the key becomes active again) so
      // anything the server finished while the user was away still lands
      // (stale-while-revalidate). The old eviction forced blank → spinner →
      // refetch on every revisit.

      // Drop any older-message pages we paged in for the conversation we're
      // leaving — the next conversation rebuilds its own scrollback window.
      setOlderMessages([]);
      setHasMoreOlder(false);

      // Abort any in-flight SSE stream so old callbacks stop writing state
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      activeSendRef.current = false;

      // Reset ALL per-conversation state — always clear messages on switch
      // so stale messages from the previous conversation don't block SWR sync
      setMessages([]);
      resetReveal();
      setIsLoading(false);
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setStreamingPlanPending(false);
      setThinkingStep(null);
      setThinkingContent("");
      setAckContent("");
      setPipelineSteps([]);
      setError(null);
      setActivePlanId(null);
      setPlanRevising(false);
      setLatestPlanMessageId(null);
    }
    prevConvIdResetRef.current = conversationId;
  }, [conversationId, resetReveal]);

  // Fetch existing messages when conversation changes
  const { data: conversationData, isLoading: isFetchingConversation, mutate } = useSWR(
    conversationId ? `/api/conversations/${conversationId}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  // sendMessage below is deliberately identity-stable (empty dep array), so it
  // must not close over `mutate` directly — SWR rebinds `mutate` every time the
  // conversation key changes, and the closure would hold the FIRST render's
  // copy, which is bound to key=null and silently no-ops. Read it through a ref.
  const mutateRef = useRef(mutate);
  mutateRef.current = mutate;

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
      // The server returns the recent window; reset scrollback paging state to
      // match it. hasMoreOlder tells the UI whether a "load earlier" affordance
      // is warranted for this conversation.
      setOlderMessages([]);
      setHasMoreOlder(Boolean(conversationData.hasMoreOlder));
      // Restore active plan from conversation metadata
      const metaPlanId = conversationData.conversation?.metadata?.active_plan_id;
      if (metaPlanId) setActivePlanId(metaPlanId);
      else setActivePlanId(null);
      // Restore latest plan message ID
      let foundLatestPlan = null;
      for (let i = conversationData.messages.length - 1; i >= 0; i--) {
        const m = conversationData.messages[i];
        if (m.metadata?.plan_id && m.metadata?.plan_data) {
          foundLatestPlan = m.id;
          break;
        }
      }
      setLatestPlanMessageId(foundLatestPlan);
      return;
    }
    // Same conv: don't overwrite if we have fresher data (just got from stream)
    const localLen = messagesRef.current.length;
    const serverLen = conversationData.messages.length;
    const localHasTemp = messagesRef.current.some((m) => String(m?.id || "").startsWith("temp-"));
    const serverHasTemp = conversationData.messages.some((m) => String(m?.id || "").startsWith("temp-"));
    if (localLen > serverLen) {
      if (localHasTemp) {
        console.info(
          `[chat:msgid] sync SKIP (localLen=${localLen} > serverLen=${serverLen}); local still has temp id — server row not committed yet`,
        );
      }
      return;
    }
    console.info(
      `[chat:msgid] sync SWAP local=${localLen} server=${serverLen} localHadTemp=${localHasTemp} serverHasTemp=${serverHasTemp}`,
    );
    setMessages(conversationData.messages);
    // Re-scan for latest plan message so the ID matches server-assigned UUIDs
    // (streaming uses temp- IDs that get replaced on revalidation)
    let syncedLatestPlan = null;
    for (let i = conversationData.messages.length - 1; i >= 0; i--) {
      const m = conversationData.messages[i];
      if (m.metadata?.plan_id && m.metadata?.plan_data) {
        syncedLatestPlan = m.id;
        break;
      }
    }
    if (syncedLatestPlan) setLatestPlanMessageId(syncedLatestPlan);
  }, [conversationData, conversationId]);

  const sendMessage = useCallback(
    async (content, mentions = { assets: [], brand: [], products: [] }, overrideConversationId = null, model = null, aspectRatio = null, layoutId = null, images = [], _agentType = null, extraMetadata = null, extraBody = null) => {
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
      console.info(
        `[chat:flow] SEND "${String(content).slice(0, 80)}" `
        + `mentions={assets:${mentions?.assets?.length || 0},products:${mentions?.products?.length || 0}} `
        + `images=${imageUrlsForMeta.length} model=${model || "default"}`,
      );

      setIsLoading(true);
      resetReveal();
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setStreamingPlanPending(false);
      setThinkingStep(null);
      setThinkingContent("");
      setAckContent("");
      setPipelineSteps([]);
      setError(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      // Declared before the try block so the catch can read the accumulated
      // partial when user-stop fires mid-stream.
      let streamedContent = "";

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
          let errorPlan = null;
          let errorHeldBack = false;
          let errorPurchasedDollars = 0;
          try {
            const errorData = await response.json();
            errorMessage = errorData.message || errorData.error || errorMessage;
            errorType = errorData.error;
            errorPlan = errorData.plan;
            errorHeldBack = errorData.heldBack || false;
            errorPurchasedDollars = errorData.purchasedDollars || 0;
          } catch (_) {
            // Non-JSON or empty body
          }
          const err = new Error(errorMessage);
          if (errorType === "out_of_credits") {
            err.type = "out_of_credits";
            err.plan = errorPlan;
            err.heldBack = errorHeldBack;
            err.purchasedDollars = errorPurchasedDollars;
          }
          throw err;
        }

        const reader = response.body.getReader();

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
            // runId (image/video tools) identifies one generation, so the step
            // timers restart when a turn runs a second one.
            setPipelineSteps(
              steps.map((s) => ({ label: s.label, status: s.status || "pending", runId: s.runId || null })),
            );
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
          onPlanPending: () => {
            if (isStale()) return;
            setStreamingPlanPending(true);
          },
          onPlanDocument: (data) => {
            if (isStale()) return;
            if (data?.plan_id) {
              setActivePlanId(data.plan_id);
              setStreamingPlanData(data);
              // Plan data is now live — drop the loading skeleton so the
              // real (clickable) card takes its place at the top of the bubble.
              setStreamingPlanPending(false);
            }
          },
          onPromptForChoice: (data) => {
            if (isStale()) return;
            setStreamingPromptForChoice(data);
          },
          onOutOfCredits: (data) => {
            // A generation was refused mid-turn for credits. Raise the SHARED
            // signal (same one the pre-turn 402 raises) so the billing modal
            // opens — the user gets the Add credits / Subscribe path instead of
            // just reading about it. Not stale-gated: the modal is global, and
            // a user who switched chats still needs to know their spend failed.
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("blot:out-of-credits", {
                  detail: {
                    plan: data?.plan || "free",
                    heldBack: data?.heldBack || false,
                    purchasedDollars: data?.purchasedDollars || 0,
                  },
                }),
              );
            }
          },
          onCampaignHealthDirty: (data) => {
            // A chat tool (record_analysis_outcome) just wrote ledger/health data. Tell the
            // open report panel to refetch NOW so the card greens out mid-stream instead of
            // waiting on SWR's next revalidation. Fires during the stream, scoped to real writes.
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("blot:campaign-health-dirty", { detail: data || {} }));
            }
          },
          onAck: (content) => {
            // Pre-LLM ack. Renders as an instant text bubble while the LLM
            // is still warming up. Crucially: does NOT touch streamingContent
            // or thinkingStep — the ThinkingIndicator (Blot mascot + cycling
            // phrases) keeps showing below the ack bubble until the first
            // real LLM chunk arrives via onChunk.
            if (isStale()) return;
            setAckContent(content);
          },
          onChunk: (chunk) => {
            if (isStale()) return;
            if (!streamedContent) {
              setThinkingStep(null);
              setThinkingContent("");
            }
            streamedContent += chunk;
            setRevealTarget(streamedContent);
          },
          onDone: (message) => {
            if (isStale()) return;
            setThinkingStep(null);
            setThinkingContent("");
            setPipelineSteps([]);
            // Clear streaming text BEFORE adding final message — React 18 batches
            // both state updates into one render, so the streaming ghost
            // disappears and the final message appears atomically (no blink)
            resetReveal();
            setAckContent("");
            setStreamingPromptForChoice(null);
            setStreamingPlanData(null);
            setStreamingPlanPending(false);
            console.info(
              `[chat:msgid] onDone received id=${message.id} isTemp=${String(message.id || "").startsWith("temp-")} `
              + `hasPendingAction=${!!message.metadata?.pending_action} `
              + `pendingActionType=${message.metadata?.pending_action?.action || "none"} localLen=${messagesRef.current.length}`,
            );
            setMessages((prev) => [...prev, message]);
            // Track latest plan message for PlanCard display
            if (message.metadata?.plan_id && message.metadata?.plan_data) {
              setLatestPlanMessageId(message.id);
              setPlanRevising(false);
            }
            // Optimistically update SWR cache so sync effect doesn't overwrite with stale data
            mutateRef.current(
              (prev) =>
                prev
                  ? { ...prev, messages: [...(prev.messages || []), message] }
                  : prev,
              { revalidate: false }
            );
            // Revalidate to fetch updated conversation metadata (e.g. hasNoImages, hasProductImages)
            mutateRef.current();
            // The assistant row persists in the BACKGROUND (the server closes the
            // stream first for latency), so the single revalidation above can win
            // the race and return BEFORE the real row is committed — leaving this
            // message stranded on its temp- id. Any HITL card on it (the plan-edit
            // approval card) then sits disabled showing "saving" until a window
            // focus or manual refresh happens to refetch. Reconcile by retrying the
            // fetch with backoff until the temp id is swapped for the real one.
            if (String(message.id || "").startsWith("temp-")) {
              console.info("[chat:msgid] onDone message is TEMP — starting reconcile loop");
              (async () => {
                for (const delay of [400, 800, 1500, 2500, 4000]) {
                  await new Promise((r) => setTimeout(r, delay));
                  // Bail if a conversation switch superseded this send.
                  if (conversationIdRef.current !== activeConversationId) {
                    console.info("[chat:msgid] reconcile ABORT — conversation switched");
                    return;
                  }
                  // Reconciled once no temp- assistant message remains.
                  if (!messagesRef.current.some((m) => String(m?.id || "").startsWith("temp-"))) {
                    console.info(`[chat:msgid] reconcile DONE after ~${delay}ms — temp id swapped for real id`);
                    return;
                  }
                  console.info(`[chat:msgid] reconcile retry (waited ${delay}ms) — still temp, calling mutateRef.current()`);
                  await mutateRef.current();
                }
                console.warn(
                  "[chat:msgid] reconcile EXHAUSTED all retries — message STILL on temp id. "
                  + "Server insert may have failed or is very slow. Apply will stay disabled.",
                );
              })();
            }
            // If this turn saved a business address to the Brand Kit (address card,
            // "Save as default"), the server committed the write before streaming.
            // Revalidate the shared brand-kit cache so a persistently-mounted
            // BrandKitPanel shows the address live — no reload. Gated so ordinary
            // turns don't pay an extra fetch.
            if (extraBody?.save_to_brand_kit) {
              globalMutate("brand-kit");
            }
            // Let the desktop-notification hook know a reply landed. It fires an
            // OS notification only when the tab/window isn't visible. Decoupled
            // event keeps this hook free of any notification concerns.
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("blot:assistant-response-done", {
                  detail: { message, conversationId: conversationIdRef.current },
                })
              );
            }
          },
        });

        return result;
      } catch (err) {
        const isAbort = err.name === "AbortError";
        // If the user navigated away, the abort is expected — don't touch state
        const stale = conversationIdRef.current !== activeConversationId;
        if (stale) return null;

        // User-initiated Stop (Stop button or Esc): keep whatever streamed as a
        // client-only message tagged `stopped` so the UI shows a small
        // "Interrupted" marker. Always append it — even when the user stopped
        // during thinking (nothing streamed yet), the marker stands alone so the
        // stop is acknowledged. Not written to the DB — survives only until
        // reload, matching the "you stopped me mid-thought" mental model.
        if (isAbort && userStopRef.current) {
          setThinkingStep(null);
          setThinkingContent("");
          setPipelineSteps([]);
          resetReveal();
          setAckContent("");
          setStreamingPromptForChoice(null);
          setStreamingPlanData(null);
          setStreamingPlanPending(false);
          const interruptedMessage = {
            id: `partial-${Date.now()}`,
            role: "assistant",
            content: streamedContent || "",
            metadata: { partial: true, stopped: true, stopped_at: new Date().toISOString() },
            created_at: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, interruptedMessage]);
          return null;
        }

        // out-of-credits isn't a failure — it's a handled state that opens the
        // billing modal upstream. Don't log it as an error or flash the error
        // banner; just re-throw below so the parent can surface the CTA.
        const isOutOfCredits = err.type === "out_of_credits";
        if (!isAbort && !isOutOfCredits) {
          console.error("sendMessage error:", err);
          setError(err.message);
        }
        setThinkingStep(null);
        setThinkingContent("");
        setPipelineSteps([]);
        resetReveal();
        setStreamingPromptForChoice(null);
        setStreamingPlanData(null);
        setStreamingPlanPending(false);
        if (!isAbort) {
          setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        }
        // Re-throw out-of-credits so the parent can surface the upgrade CTA.
        if (err.type === "out_of_credits") throw err;
        return null;
      } finally {
        // Only clean up refs/loading if this send still owns the current conversation
        if (conversationIdRef.current === activeConversationId) {
          abortControllerRef.current = null;
          activeSendRef.current = false;
          userStopRef.current = false;
          setIsLoading(false);
        }
        // Notify cohort-draft hook to revalidate. Blot's creative-phase
        // tools (apply_field_revision, regenerate_single_ad, etc.) write
        // straight to creative_cohort_drafts during the stream. Without a
        // refetch here, the editor sits on stale data until the next
        // poll — and ready_for_edit pauses polling entirely. Cheap event
        // dispatch + SWR dedupe means we can fire it on every turn.
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("blot:chat-turn-complete"));
        }
      }
    },
    // Intentionally minimal: everything else this reads comes from refs so
    // sendMessage keeps a stable identity across renders. Both reveal helpers
    // are stable useCallbacks, so listing them doesn't change that.
    [resetReveal, setRevealTarget]
  );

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

  const clearMessages = useCallback(() => {
    setMessages([]);
    setOlderMessages([]);
    setHasMoreOlder(false);
    setError(null);
  }, []);

  const clearError = useCallback(() => setError(null), []);
  const refetchMessages = useCallback(() => mutate?.(), [mutate]);

  // Page in the next batch of earlier messages (scrollback). Cursors on the
  // oldest message we currently hold and prepends strictly-older rows. No-ops
  // while a page is in flight or once the history is exhausted.
  const loadOlder = useCallback(async () => {
    if (!conversationId || isLoadingOlder || !hasMoreOlder) return;
    const cursor = (olderMessages[0] || messagesRef.current[0])?.created_at;
    if (!cursor) return;
    setIsLoadingOlder(true);
    try {
      const res = await fetch(
        `/api/conversations/${conversationId}?before=${encodeURIComponent(cursor)}`,
      );
      if (!res.ok) return;
      const data = await res.json();
      const page = Array.isArray(data?.messages) ? data.messages : [];
      if (page.length > 0) {
        setOlderMessages((prev) => {
          // Dedupe against everything already displayed — defensive against any
          // created_at tie at the page boundary.
          const seen = new Set([...prev, ...messagesRef.current].map((m) => m.id));
          const fresh = page.filter((m) => !seen.has(m.id));
          return [...fresh, ...prev];
        });
      }
      setHasMoreOlder(Boolean(data?.hasMoreOlder));
    } catch (_) {
      // Network blip — leave hasMoreOlder set so a later scroll can retry.
    } finally {
      setIsLoadingOlder(false);
    }
  }, [conversationId, isLoadingOlder, hasMoreOlder, olderMessages]);

  // The full chronological list the UI renders: earlier pages first, then the
  // live window. Concatenation only — both halves are already ordered and
  // non-overlapping (older pages are strictly older than the window).
  const allMessages = useMemo(
    () => (olderMessages.length === 0 ? messages : [...olderMessages, ...messages]),
    [olderMessages, messages],
  );

  // Listen for cross-component refresh signals. Specifically:
  //   `blot:generation-complete` — fired by useCohortDraft when its polling
  //   catches the generating → ready_for_edit transition. At that moment
  //   runBatch has just inserted a system-authored completion message into
  //   chat_messages server-side, but our SWR cache has no idea (no polling,
  //   focus-only revalidation). Without this listener, generation finishes
  //   but the chat surface stays silent until the user refreshes the page.
  useEffect(() => {
    if (typeof window === "undefined") return;
    function onGenerationComplete() {
      if (!conversationId) return;
      mutate?.();
    }
    window.addEventListener("blot:generation-complete", onGenerationComplete);
    return () => window.removeEventListener("blot:generation-complete", onGenerationComplete);
  }, [conversationId, mutate]);

  // User-initiated Stop. Flags the abort source so the catch block keeps the
  // partial as a real message instead of discarding it. No-op when nothing is
  // in flight.
  const abort = useCallback(() => {
    if (!activeSendRef.current) return;
    userStopRef.current = true;
    abortControllerRef.current?.abort();
  }, []);

  return {
    messages: allMessages,
    loadOlder,
    hasMoreOlder,
    isLoadingOlder,
    conversationData,
    isLoading,
    isFetchingConversation,
    streamingContent: revealedContent,
    ackContent,
    streamingPromptForChoice,
    streamingPlanData,
    streamingPlanPending,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    activePlanId,
    sendMessage,
    abort,
    clearMessages,
    clearError,
    refetchMessages,
    latestPlanMessageId,
    planRevising,
    updateMessagePlanData,
  };
}
