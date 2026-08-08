"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { ChatMessage } from "../ChatMessage";
import { ReviewPromptCard } from "@/components/features/feedback";
import { computeSupersededUseCreativeIds } from "../GeneratedImageCard/computeSuperseded";
import { computeRedraftSupersession } from "../AdRegenerationApprovalCard/computeSupersededRedrafts";
import { SupersededCreativesProvider } from "../GeneratedImageCard/SupersededCreativesContext";
import { parseAddressConfirm } from "../BusinessAddressChoice/addressPromptText";

function getLatestPendingMessageId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "assistant" && m?.metadata?.pending_action) {
      return m.id;
    }
  }
  return null;
}

/**
 * Find the most recent assistant message that contains a plan_edit pending_action
 * with status === "pending" (or no status set yet — defaults to pending).
 *
 * Earlier plan_edit cards in the same conversation that are also "pending" render
 * as stale (no buttons, faded "no action taken" label). This is the derived stale
 * state — recomputed every render, so reloads, navigation, and logouts stay
 * consistent without any DB writes.
 */
function getLatestActivePlanEditId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    const pa = m?.metadata?.pending_action;
    if (pa?.action !== "update_plan") continue;
    const status = m?.metadata?.pending_action_status || "pending";
    if (status === "pending") return m.id;
  }
  return null;
}

/**
 * Resolve each business-address card from the message stream — durable across
 * reload (derived from persisted messages, not ephemeral hide-state). The first
 * USER message after an address prompt is the resolver: if it's the card's
 * confirm text we show "Address entered: <address>"; anything else means the
 * user typed past the card, so it resolves to "skipped". A prompt with no user
 * message after it is still pending → the card keeps rendering.
 * Returns Map<messageId, { status: 'entered'|'skipped', display?: string }>.
 */
function deriveBusinessAddressResolutions(messages) {
  const map = new Map();
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    if (m?.metadata?.prompt_for_choice?.type !== "business_address") continue;
    let resolver = null;
    for (let j = i + 1; j < messages.length; j++) {
      if (messages[j]?.role === "user") { resolver = messages[j]; break; }
    }
    if (!resolver) continue; // no answer yet → card stays live
    const entered = parseAddressConfirm(resolver.content);
    map.set(m.id, entered ? { status: "entered", display: entered } : { status: "skipped" });
  }
  return map;
}

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", ackContent = "", streamingPromptForChoice = null, thinkingStep, thinkingContent, pipelineSteps, variant, conversationId, onRefetchMessages, onRejectWithFollowUp, onSendMessage, onProductSelectionConfirm, hasAudienceTypeSelected, hasProductImagesSelected, productImagesSelectionStatus = "pending", optimisticProductImagesResolved = false, hasBudgetAndObjective, onProductImagesChoiceSelected, onViewPlan, streamingPlanData, streamingPlanPending = false, onUploadFile, onNewChat, latestPlanMessageId, planRevising, planViewed, chatImages, onPlanEditApply, currentPlan, products = [], assets = [] }) {
  const latestPendingId = getLatestPendingMessageId(messages);
  const latestActivePlanEditId = getLatestActivePlanEditId(messages);
  // Entry ids whose "Use creative" is superseded by a newer card for the same ad
  // box (e.g. after the user edits a generated creative). Those cards keep Edit +
  // Save to library; only their Use-creative button is disabled.
  const supersededUseCreativeIds = useMemo(
    () => computeSupersededUseCreativeIds(messages),
    [messages],
  );
  // Redraft cards an newer proposal for the same ad has replaced — they render
  // as a record, without buttons.
  // Also yields what each surviving card has to carry forward: rows the card it
  // replaced still had pending and it doesn't cover itself.
  const { superseded: supersededRedraftIds, inherited: inheritedRedraftRows } = useMemo(
    () => computeRedraftSupersession(messages),
    [messages],
  );
  // Durable resolved-state for the inline address card (entered vs skipped).
  const businessAddressResolutions = useMemo(
    () => deriveBusinessAddressResolutions(messages),
    [messages],
  );
  // Index of the most recent user message. Assistant messages older than this
  // index are "stale for inline action chips" — specifically the [Go] chip the
  // intro-summary turn writes into prose. Once the user has typed anything in
  // chat after seeing that summary, hitting Go in scrollback would re-confirm
  // an intent the user has already moved past, so we disable it.
  const latestUserMessageIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === "user") return i;
    }
    return -1;
  })();
  const [cascadedPendingAction, setCascadedPendingAction] = useState(null);

  useEffect(() => {
    setCascadedPendingAction(null);
  }, [conversationId]);

  const [hiddenChoiceMessageIds, setHiddenChoiceMessageIds] = useState(() => new Set());

  useEffect(() => {
    setHiddenChoiceMessageIds(new Set());
  }, [conversationId]);
  const [hiddenProductImagesMessageIds, setHiddenProductImagesMessageIds] = useState(() => new Set());
  const [hiddenProductSelectionMessageIds, setHiddenProductSelectionMessageIds] = useState(() => new Set());
  const [productSelectionCompletedCount, setProductSelectionCompletedCount] = useState(() => new Map());

  // Track whether the most recent user message was from MC submit (vs typed in chat input)
  const mcSubmitFlagRef = useRef(false);
  const prevMessageCountRef = useRef(messages.length);

  const handleChoiceSelected = useCallback((messageId) => {
    mcSubmitFlagRef.current = true;
    setHiddenChoiceMessageIds((prev) => new Set(prev).add(messageId));
  }, []);

  // Auto-close active MC cards when user sends a non-MC message mid-flow
  useEffect(() => {
    const prevCount = prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    if (messages.length <= prevCount) return;
    // Check if the newest message is a user message
    const newest = messages[messages.length - 1];
    if (newest?.role !== "user") return;
    // If this was an MC submit, clear flag and skip
    if (mcSubmitFlagRef.current) {
      mcSubmitFlagRef.current = false;
      return;
    }
    // Find active (unhidden) choice cards and hide them — MC plan_questions and
    // the new-campaign choice. If the user types instead of clicking a button,
    // the stale card dismisses.
    const activeMCIds = messages.filter(
      (m) =>
        m.role === "assistant" &&
        (m.metadata?.prompt_for_choice?.type === "plan_questions" || m.metadata?.new_campaign_choice) &&
        !hiddenChoiceMessageIds.has(m.id)
    ).map((m) => m.id);
    if (activeMCIds.length > 0) {
      setHiddenChoiceMessageIds((prev) => {
        const next = new Set(prev);
        activeMCIds.forEach((id) => next.add(id));
        return next;
      });
    }
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProductImagesChoiceSelected = useCallback(
    (messageId) => {
      setHiddenProductImagesMessageIds((prev) => new Set(prev).add(messageId));
      onProductImagesChoiceSelected?.(messageId);
    },
    [onProductImagesChoiceSelected]
  );

  const handleProductSelectionSelected = useCallback((messageId, count) => {
    setHiddenProductSelectionMessageIds((prev) => new Set(prev).add(messageId));
    setProductSelectionCompletedCount((prev) => new Map(prev).set(messageId, count));
  }, []);

  return (
    <SupersededCreativesProvider value={supersededUseCreativeIds}>
    <div className="min-h-0 overflow-y-auto space-y-1 pt-4 pb-12">
        {messages.map((message, index) => (
          <ChatMessage
            key={message.id}
            message={message}
            variant={variant}
            conversationId={conversationId}
            isLatestPendingMessage={message.role === "assistant" && message.id === latestPendingId}
            isLatestActivePlanEdit={message.role === "assistant" && message.id === latestActivePlanEditId}
            redraftSuperseded={supersededRedraftIds.has(message.id)}
            redraftInherited={inheritedRedraftRows.get(message.id) || null}
            goChipStale={
              message.role === "assistant"
              && latestUserMessageIndex >= 0
              && index < latestUserMessageIndex
            }
            onPlanEditApply={onPlanEditApply}
            currentPlan={currentPlan}
            onRefetchMessages={onRefetchMessages}
            onRejectWithFollowUp={onRejectWithFollowUp}
            onSendMessage={onSendMessage}
            onChoiceSelected={handleChoiceSelected}
            onProductImagesChoiceSelected={handleProductImagesChoiceSelected}
            onProductSelectionConfirm={onProductSelectionConfirm}
            onProductSelectionSelected={handleProductSelectionSelected}
            hasAudienceTypeSelected={hasAudienceTypeSelected}
            hasProductImagesSelected={hasProductImagesSelected}
            productImagesSelectionStatus={productImagesSelectionStatus}
            optimisticProductImagesResolved={optimisticProductImagesResolved}
            hasBudgetAndObjective={hasBudgetAndObjective}
            hiddenChoiceMessageIds={hiddenChoiceMessageIds}
            hiddenProductImagesMessageIds={hiddenProductImagesMessageIds}
            hiddenProductSelectionMessageIds={hiddenProductSelectionMessageIds}
            businessAddressResolution={businessAddressResolutions.get(message.id) || null}
            productSelectionCompletedCount={productSelectionCompletedCount}
            cascadedPendingAction={cascadedPendingAction}
            onCascadedPendingActionChange={setCascadedPendingAction}
            onViewPlan={onViewPlan}
            onUploadFile={onUploadFile}
            onNewChat={onNewChat}
            latestPlanMessageId={latestPlanMessageId}
            planRevising={planRevising}
            planViewed={planViewed}
            chatImages={chatImages}
            products={products}
            assets={assets}
          />
        ))}
        {(ackContent || streamingContent || streamingPlanData) && (
          <ChatMessage
            key="streaming"
            message={{
              id: "streaming",
              role: "assistant",
              // Combine the pre-LLM ack with the streamed LLM content so they
              // read as one continuous message. The ack shows instantly; the
              // LLM body appends below as chunks arrive.
              content: ackContent && streamingContent
                ? `${ackContent}\n\n${streamingContent}`
                : (ackContent || streamingContent || ""),
              metadata: {
                // Choice cards (account/campaign pickers, budget/audience/product
                // choices) are deliberately NOT rendered on the streaming bubble.
                // The prompt_for_choice event arrives mid-stream — before the LLM
                // text finishes — so rendering it here let the user click an option
                // while the turn was still in flight, which raced the send and made
                // the first pick behave like a stray input. The card instead lands
                // with the persisted message on `done` (it carries prompt_for_choice
                // in its metadata), so options only appear once the reply is complete.
                //
                // plan_id/plan_data drive the "Revising plan..." status text on
                // the bubble. The View Plan pill above the composer (gated on
                // hasPlan) is the affordance for opening the plan itself.
                ...(streamingPlanData?.plan_id && {
                  plan_id: streamingPlanData.plan_id,
                  plan_data: streamingPlanData.plan_data,
                }),
              },
            }}
            isStreaming={!!streamingContent}
            // The build checklist below is already saying "working", with a spinner and a live
            // timer per step. The typewriter caret on top of it is a SECOND thing blinking for
            // the same reason, and two competing signals read as noise (same call the thinking
            // header makes when it drops its cycling phrase for a calm one). Caret stays for
            // ordinary streaming replies, where it's the only progress cue there is.
            showCaret={!(pipelineSteps?.length > 0)}
            variant={variant}
            conversationId={conversationId}
            onRefetchMessages={onRefetchMessages}
            onRejectWithFollowUp={onRejectWithFollowUp}
            onSendMessage={onSendMessage}
            onChoiceSelected={handleChoiceSelected}
            onProductImagesChoiceSelected={handleProductImagesChoiceSelected}
            onProductSelectionConfirm={onProductSelectionConfirm}
            onProductSelectionSelected={handleProductSelectionSelected}
            hasAudienceTypeSelected={hasAudienceTypeSelected}
            hasProductImagesSelected={hasProductImagesSelected}
            productImagesSelectionStatus={productImagesSelectionStatus}
            optimisticProductImagesResolved={optimisticProductImagesResolved}
            hasBudgetAndObjective={hasBudgetAndObjective}
            hiddenChoiceMessageIds={hiddenChoiceMessageIds}
            hiddenProductImagesMessageIds={hiddenProductImagesMessageIds}
            hiddenProductSelectionMessageIds={hiddenProductSelectionMessageIds}
            productSelectionCompletedCount={productSelectionCompletedCount}
            cascadedPendingAction={cascadedPendingAction}
            onCascadedPendingActionChange={setCascadedPendingAction}
            onViewPlan={onViewPlan}
            onUploadFile={onUploadFile}
            planViewed={planViewed}
            chatImages={chatImages}
          />
        )}
      {isLoading && (pipelineSteps?.length > 0 || !streamingContent) && (
        <ChatMessage key="thinking" isThinking thinkingStep={thinkingStep} thinkingContent={thinkingContent} pipelineSteps={pipelineSteps} />
      )}
      {/* Testimonial ask, at the foot of the thread once the turn settles. The
          card self-hides unless the server says this user is eligible, so the
          only gate here is "don't interrupt a stream in progress". */}
      {!isLoading && messages.length > 0 && <ReviewPromptCard />}
    </div>
    </SupersededCreativesProvider>
  );
}
