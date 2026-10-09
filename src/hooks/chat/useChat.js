"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { imageUrlsOf } from "@/lib/utils/chatImageUrls";
import useSWR, { mutate as globalMutate } from "swr";
import { parseSSEStream } from "@/lib/utils";
import { useStreamReveal } from "./useStreamReveal";
import {
  pipelineStepsWhileTalking,
  isPipelineFinished,
  FINISHED_PIPELINE_DWELL_MS,
} from "./pipelineVisibility";
import { fetchConversation, isMissingConversation } from "./conversationFetch";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";

/**
 * The list ChatHistory renders, from the two halves the hook keeps separately.
 *
 * ⚠️ Ids must be unique across the result. ChatHistory keys on `message.id`, so
 * one repeat is a React "two children with the same key" error and a message
 * that may render twice or not at all. The halves are *supposed* to be
 * disjoint — loadOlder filters its page against the window — but that check
 * runs once, at fetch time, while the window is replaced from the SWR cache
 * afterwards and independently of it.
 *
 * ⚠️ The window wins. It carries the streaming, optimistic and just-persisted
 * state; the older copy is a plain historical row.
 *
 * @param {Array} olderMessages Earlier pages, oldest first.
 * @param {Array} messages The live window, oldest first.
 */
export function mergeMessageWindows(olderMessages, messages) {
  if (!olderMessages?.length) return messages;
  const inWindow = new Set(messages.map((m) => m.id));
  return [...olderMessages.filter((m) => !inWindow.has(m.id)), ...messages];
}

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
    whenCaughtUp: whenRevealCaughtUp,
  } = useStreamReveal();
  // A finished turn waiting for its typing to end before the saved message swaps in.
  const finalizeRef = useRef(null);
  const [thinkingStep, setThinkingStep] = useState(null);
  /**
   * What this whole turn is doing, as opposed to what it is doing right now.
   *
   * ⚠️ IT DOES NOT MOVE WITH THE STEPS. The indicator's header used to be whatever label
   * arrived last, so a three-minute ads turn ended up headed "Checking the ads hold
   * up..." — a two-second validation — while the work being waited on sat in the list
   * below. Sent once per turn and cleared with it; null on an ordinary chat turn.
   */
  const [thinkingHeadline, setThinkingHeadline] = useState(null);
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
  const [planPendingProduct, setPlanPendingProduct] = useState(null);
  const [latestPlanMessageId, setLatestPlanMessageId] = useState(null);
  const [planRevising, setPlanRevising] = useState(false);

  // Keep a ref to the current conversationId for use in async callbacks
  const conversationIdRef = useRef(conversationId);
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  /**
   * The pending hand-off for a checklist that has finished while Blot is still
   * thinking. A ref because it is cancelled from stream callbacks that are created
   * once per send, and because a stale timer firing into a later turn would clear a
   * checklist that is genuinely running.
   */
  const pipelineDwellRef = useRef(null);
  const cancelPipelineDwell = useCallback(() => {
    if (pipelineDwellRef.current) {
      clearTimeout(pipelineDwellRef.current);
      pipelineDwellRef.current = null;
    }
  }, []);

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
      // Intentionally don't evict the leaving conversation's SWR cache.
      // Keeping it warm lets a revisit paint its messages instantly from
      // cache; SWR revalidates on remount (the key becomes active again) so
      // anything the server finished while the user was away still lands
      // (stale-while-revalidate).

      // Drop any older-message pages we paged in for the conversation we're
      // leaving — the next conversation rebuilds its own scrollback window.
      setOlderMessages([]);
      setHasMoreOlder(false);

      // Abort any in-flight SSE stream so old callbacks stop writing state
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      activeSendRef.current = false;

      // Reset all per-conversation state — always clear messages on switch
      // so stale messages from the previous conversation don't block SWR sync
      finalizeRef.current = null;
      setMessages([]);
      resetReveal();
      setIsLoading(false);
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setStreamingPlanPending(false);
      setThinkingStep(null);
      setThinkingHeadline(null);
      setAckContent("");
      cancelPipelineDwell();
      setPipelineSteps([]);
      setError(null);
      setActivePlanId(null);
      setPlanRevising(false);
      setLatestPlanMessageId(null);
    }
    prevConvIdResetRef.current = conversationId;
  }, [conversationId, resetReveal, cancelPipelineDwell]);

  // A hand-off scheduled for a checklist that is no longer on screen must not
  // fire — unmounting mid-turn (closing the panel, navigating away) is the case.
  useEffect(() => cancelPipelineDwell, [cancelPipelineDwell]);

  // Fetch existing messages when conversation changes
  const {
    data: conversationData,
    error: conversationFetchError,
    isLoading: isFetchingConversation,
    mutate,
  } = useSWR(
    conversationId ? `/api/conversations/${conversationId}` : null,
    fetchConversation,
    { revalidateOnFocus: false }
  );

  /**
   * The open conversation's own metadata, readable from inside a stream callback.
   *
   * A ref because `onDone` is created once per send and needs the value at call
   * time, not the one captured when the stream started.
   */
  const conversationMetaRef = useRef(null);
  conversationMetaRef.current = conversationData?.conversation?.metadata || null;

  // This conversation is gone for THIS user — deleted, or never theirs. The
  // caller drops the id and opens a fresh chat rather than leaving them staring
  // at an empty one. Deliberately narrow: only the two statuses that mean the id
  // itself is bad. A 500 or an offline blip must never discard where they were,
  // so everything else falls through to SWR's own retry.
  const conversationMissing = isMissingConversation(conversationFetchError);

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
    if (localLen > serverLen) return;
    setMessages(conversationData.messages);
    // Re-scan for latest plan message so the ID matches server-assigned UUIDs.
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

      if (!activeConversationId || !content.trim()) return null;

      // Guard SWR sync from overwriting our optimistic messages
      activeSendRef.current = true;

      // Add optimistic user message IMMEDIATELY (before any network call)
      const optimisticId = `optimistic-${Date.now()}`;
      const imageUrlsForMeta = imageUrlsOf(images);
      const optimisticUserMessage = {
        id: optimisticId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrlsForMeta?.length > 0 && { image_urls: imageUrlsForMeta }), ...extraMetadata },
        created_at: new Date().toISOString(),
      };
      // A reply still typing lands first, so the thread stays in order.
      finalizeRef.current?.();
      setMessages((prev) => [...prev, optimisticUserMessage]);

      setIsLoading(true);
      resetReveal();
      setStreamingPromptForChoice(null);
      setStreamingPlanData(null);
      setStreamingPlanPending(false);
      setThinkingStep(null);
      setThinkingHeadline(null);
      setAckContent("");
      cancelPipelineDwell();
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
          // The trial deadline, not the balance. Kept as its own type so the
          // draft-restoring listener and the modal can tell the two apart — an
          // expired trial usually still has credits, and saying "you're out of
          // credits" to someone looking at a balance is a lie they can check.
          if (errorType === "trial_over") {
            err.type = "trial_over";
            err.plan = errorPlan;
          }
          throw err;
        }

        const reader = response.body.getReader();

        // Guard: skip all state writes if the user navigated away from this conversation
        const isStale = () => conversationIdRef.current !== activeConversationId;
        // Set when a status label arrives after a checklist finished, so the checklist's
        // hand-off doesn't clear a label that is describing newer work.
        let labelSinceChecklist = false;

        const result = await parseSSEStream(reader, {
          onUserMessage: (message) => {
            if (isStale()) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticId ? message : m))
            );
          },
          onThinking: (step) => {
            if (isStale()) return;
            labelSinceChecklist = true;
            setThinkingStep(step);
          },
          onThinkingHeadline: (step) => {
            if (isStale()) return;
            setThinkingHeadline(step);
          },
          onPipelinePlan: (steps) => {
            if (isStale()) return;
            // runId (image/video tools) identifies one generation, so the step
            // timers restart when a turn runs a second one.
            const next = steps.map((s) => ({
              label: s.label, status: s.status || "pending", runId: s.runId || null, ms: s.ms ?? null,
            }));
            setPipelineSteps(next);

            // Any new list supersedes a pending hand-off — a second tool starting is
            // exactly the case where the old one must NOT be cleared out from under it.
            cancelPipelineDwell();
            if (!isPipelineFinished(next)) return;

            /**
             * Finished, and Blot is not talking yet. Hold the ticked list for a beat so
             * it registers as done, then hand the wait back to the thinking indicator —
             * the model still has to think and produce a first token, and that is a
             * 5-15s stare at static checkmarks otherwise. A first chunk arriving sooner
             * clears it anyway (see onChunk), whichever comes first.
             *
             * thinkingStep goes with it: it is the checklist's header, and left behind
             * it would keep announcing "Designing your ad..." over a finished
             * generation. Cleared here it falls back to the cycling phrases, which is
             * the honest read — Blot is thinking. Unless a label for the next piece of
             * work arrived in the meantime: that one is true, so it stays.
             */
            labelSinceChecklist = false;
            pipelineDwellRef.current = setTimeout(() => {
              pipelineDwellRef.current = null;
              if (isStale()) return;
              setPipelineSteps((prev) => (isPipelineFinished(prev) ? [] : prev));
              if (!labelSinceChecklist) setThinkingStep((prev) => (prev === null ? prev : null));
            }, FINISHED_PIPELINE_DWELL_MS);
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
            setThinkingStep(null);
          },
          onPlanPending: (data) => {
            if (isStale()) return;
            setStreamingPlanPending(true);
            // Which product the draft being built is for, so the panel's row can name it
            // ("Planning a campaign for Ellie Pad") rather than saying "your campaign".
            setPlanPendingProduct(data?.product || null);
          },
          onPlanDocument: (data) => {
            if (isStale()) return;
            if (data?.plan_id) {
              // Blot just saved a campaign + plan row. The Campaigns panel's
              // list stays mounted behind whatever is on screen, so without
              // this the new draft doesn't exist as far as the Drafts tab is
              // concerned until something else refetches — and the "Blot is
              // building this" row waits on the same count.
              refreshCampaignsList();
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
          onPlanFilling: (data) => {
            // Blot is writing into the draft the owner has open beside the chat.
            // The builder dims its pane on this and clears on plan_filled — see
            // CampaignDetailContent's blotFilling. Deliberately NOT stale-gated:
            // the write happens whatever chat the user is looking at, and a
            // panel left dimmed because they switched tabs mid-turn is worse
            // than a dim they did not need.
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("blot:plan-filling", { detail: data || {} }));
            }
          },
          onPlanFilled: (data) => {
            // Write the new plan_data straight into the caches the panel reads,
            // so the form shows the filled fields the moment they land rather
            // than on SWR's next revalidation. Same fan-out the manual edit path
            // uses, so one write updates the brief, the ad sets, and the tree.
            if (typeof window === "undefined") return;
            if (data?.plan_data && data?.planId) {
              broadcastPlanAdsUpdate(data.planId, {
                plan: { id: data.planId, plan_data: data.plan_data },
              });
            }
            window.dispatchEvent(new CustomEvent("blot:plan-filled", { detail: data || {} }));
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
            if (!streamedContent) setThinkingStep(null);
            // A finished checklist goes away the moment Blot starts talking, on
            // every chunk, not just the turn's first — a tool that runs mid-reply
            // puts its checklist up long after the first chunk was spent. See
            // pipelineVisibility for why the client owns this call, and why calling
            // it every chunk costs nothing.
            //
            // ⚠️ thinkingStep stays on the first chunk. It is the checklist's
            // header, and a tool running while text streams still needs to name
            // itself — clearing it here would relabel a live image generation
            // "Building your plan" (ThinkingIndicator's fallback).
            setPipelineSteps(pipelineStepsWhileTalking);
            streamedContent += chunk;
            setRevealTarget(streamedContent);
          },
          onDone: (message) => {
            if (isStale()) return;
            setThinkingStep(null);
            cancelPipelineDwell();
            setPipelineSteps([]);
            /**
             * ⚠️ THE SWAP WAITS FOR THE TYPING. Resetting the reveal here cut it off, so a
             * reply that landed in one piece (every assembled message: the angle menu, the
             * concepts, the picture question) printed instantly, and a streamed one lost its
             * last seconds. Held in finalizeRef so a new send can run it first and the thread
             * stays in order.
             */
            const finalize = () => {
              if (finalizeRef.current !== finalize) return;
              finalizeRef.current = null;
              if (isStale()) return;
              // Clear streaming text BEFORE adding final message — React 18 batches
              // both state updates into one render, so the streaming ghost
              // disappears and the final message appears atomically (no blink)
              resetReveal();
              setAckContent("");
              setStreamingPromptForChoice(null);
              setStreamingPlanData(null);
              setStreamingPlanPending(false);
              setMessages((prev) => [...prev, message]);
              // Track latest plan message for PlanCard display
              if (message.metadata?.plan_id && message.metadata?.plan_data) {
                setLatestPlanMessageId(message.id);
                setPlanRevising(false);
                /**
                 * ⚠️ This is the instant a campaign_plans row exists, as far as the
                 * browser is concerned. The row is written server-side mid-stream
                 * (see api/chat/stream), so no client fetch knows about it until
                 * something asks — and the welcome tutorial's "Draft a campaign"
                 * item is derived from exactly that row.
                 */
                globalMutate("tutorial");
              }
              /**
               * ⚠️ The analysis signal is recorded server-side, inside a tool, so
               * nothing in this tree would otherwise learn it happened.
               * analyze_ad_performance writes it (see lib/tutorial/taskSignals) and
               * this is the first moment the browser is back in the loop.
               *
               * ⚠️ Campaign-pinned threads only. That tool exists only on the
               * analyst persona, which only runs when the conversation carries a
               * campaign_id, so revalidating on every finished turn everywhere would
               * spend a request per turn to learn nothing in most of them.
               */
              if (conversationMetaRef.current?.campaign_id) {
                globalMutate("tutorial");
              }
              // Optimistically update SWR cache so sync effect doesn't overwrite with stale data.
              //
              // ⚠️ Only if it is not already there. A revalidation that lands
              // between the stream finishing and this running already has the
              // persisted row, and appending on top of it would put the same id in
              // the cache twice — which the sync effect below then copies into
              // `messages` wholesale, and React renders as two children with the
              // same key.
              mutateRef.current(
                (prev) => {
                  if (!prev) return prev;
                  const existing = prev.messages || [];
                  if (existing.some((m) => m.id === message.id)) return prev;
                  return { ...prev, messages: [...existing, message] };
                },
                { revalidate: false }
              );
              // Revalidate to fetch updated conversation metadata (e.g. hasNoImages, hasProductImages)
              mutateRef.current();
              // No reconciliation loop here on purpose. `done` arrives only after
              // the row is committed, so `message` is the real row and the
              // revalidation above cannot race it.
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
            };
            finalizeRef.current = finalize;
            whenRevealCaughtUp().then(finalize);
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
          cancelPipelineDwell();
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

        // out-of-credits and trial-over aren't failures — they're handled states
        // that open a billing modal upstream. Don't log them as errors or flash
        // the error banner; just re-throw below so the parent can surface the CTA.
        const isBillingBlock = err.type === "out_of_credits" || err.type === "trial_over";
        if (!isAbort && !isBillingBlock) {
          console.error("sendMessage error:", err);
          setError(err.message);
        }
        setThinkingStep(null);
        cancelPipelineDwell();
        setPipelineSteps([]);
        resetReveal();
        setStreamingPromptForChoice(null);
        setStreamingPlanData(null);
        setStreamingPlanPending(false);
        if (!isAbort) {
          setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        }
        // Re-throw either billing block so the parent can surface the upgrade CTA.
        if (isBillingBlock) throw err;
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
    // sendMessage keeps a stable identity across renders. The reveal helpers and
    // cancelPipelineDwell are all stable useCallbacks, so listing them doesn't
    // change that.
    [resetReveal, setRevealTarget, whenRevealCaughtUp, cancelPipelineDwell]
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

  // Earlier pages first, then the live window. See mergeMessageWindows.
  const allMessages = useMemo(
    () => mergeMessageWindows(olderMessages, messages),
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

  /**
   * Put a client-side notice into the thread. NOT persisted and never sent to the
   * server — it exists so a refused action leaves a visible trace in the
   * conversation instead of only a modal that can be dismissed into silence.
   *
   * ⚠️ Narrow on purpose, rather than exposing setMessages. Handing the raw
   * setter out would let any caller rewrite history in a hook whose entire job is
   * keeping the thread consistent with chat_messages. This can only append, and
   * only a notice.
   */
  const appendLocalNotice = useCallback((content, kind) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `notice-${kind}-${Date.now()}`,
        role: "assistant",
        content,
        // `local_notice` is the flag anything persisting or re-sending must check.
        metadata: { local_notice: true, kind },
        created_at: new Date().toISOString(),
      },
    ]);
  }, []);

  /**
   * A row the client already knows the words of, shown before its save lands
   * (the tutorial's scripted lines). `isSame` stops a second copy of a row the
   * thread already has. The next refetch replaces the list with the saved one.
   */
  const appendLocalMessage = useCallback((message, isSame = () => false) => {
    setMessages((prev) => (prev.some((m) => m.id === message.id || isSame(m)) ? prev : [...prev, message]));
  }, []);

  return {
    messages: allMessages,
    appendLocalNotice,
    appendLocalMessage,
    loadOlder,
    hasMoreOlder,
    isLoadingOlder,
    conversationData,
    conversationMissing,
    isLoading,
    isFetchingConversation,
    streamingContent: revealedContent,
    ackContent,
    streamingPromptForChoice,
    streamingPlanData,
    streamingPlanPending,
    planPendingProduct,
    thinkingStep,
    thinkingHeadline,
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
