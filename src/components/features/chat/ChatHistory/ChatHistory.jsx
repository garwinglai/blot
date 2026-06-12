"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { ChatMessage } from "../ChatMessage";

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
 * Set of setup_card assistant message IDs whose Continue affordance is
 * stale because a later assistant message already exists. Used to hide the
 * PlanContinueButton once the user's Continue click has been answered —
 * scrolling back to an old setup card shouldn't re-offer the button, and
 * a stuck "Setting up..." button shouldn't linger after the reply lands.
 */
function getSetupCardsWithReply(messages) {
  const result = new Set();
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    if (!m?.metadata?.setup_card || !m?.metadata?.plan_continue) continue;
    for (let j = i + 1; j < messages.length; j++) {
      if (messages[j]?.role === "assistant") {
        result.add(m.id);
        break;
      }
    }
  }
  return result;
}

/**
 * Find the most recent assistant message that surfaced an intake card.
 * Earlier surfaces in the same conversation are considered SUPERSEDED — they
 * render as stale (greyed + "Replaced" badge, submit disabled). The latest
 * is the only actionable surface. Recomputed every render; no DB state.
 */
function getLatestIntakeCardId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    if (m?.metadata?.intake_card_request) {
      return m.id;
    }
  }
  return null;
}

/**
 * Find the most recent assistant message that surfaced a recommendations
 * card. Earlier surfaces are SUPERSEDED — their "Proceed to plan" button
 * is hidden so a scroll-back click can't re-trigger the acknowledge flow.
 * Same pattern as getLatestIntakeCardId.
 */
function getLatestRecommendationsCardId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "assistant") continue;
    if (m?.metadata?.recommendations) {
      return m.id;
    }
  }
  return null;
}

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", ackContent = "", streamingPromptForChoice = null, thinkingStep, thinkingContent, pipelineSteps, variant, conversationId, onRefetchMessages, onRejectWithFollowUp, onSendMessage, onProductSelectionConfirm, hasAudienceTypeSelected, hasProductImagesSelected, productImagesSelectionStatus = "pending", optimisticProductImagesResolved = false, hasBudgetAndObjective, onProductImagesChoiceSelected, onViewPlan, streamingPlanData, streamingPlanPending = false, onUploadFile, onNewChat, latestPlanMessageId, planRevising, planViewed, chatImages, onPlanEditApply, currentPlan, products = [], assets = [], onStartPlanning, isPlanning = false }) {
  const latestPendingId = getLatestPendingMessageId(messages);
  const latestActivePlanEditId = getLatestActivePlanEditId(messages);
  const latestIntakeCardId = getLatestIntakeCardId(messages);
  const latestRecommendationsCardId = getLatestRecommendationsCardId(messages);
  const setupCardsWithReply = getSetupCardsWithReply(messages);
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
    <div className="min-h-0 overflow-y-auto space-y-1 pt-4 pb-12">
        {messages.map((message, index) => (
          <ChatMessage
            key={message.id}
            message={message}
            variant={variant}
            conversationId={conversationId}
            isLatestPendingMessage={message.role === "assistant" && message.id === latestPendingId}
            isLatestActivePlanEdit={message.role === "assistant" && message.id === latestActivePlanEditId}
            goChipStale={
              message.role === "assistant"
              && latestUserMessageIndex >= 0
              && index < latestUserMessageIndex
            }
            intakeCardSuperseded={
              message.role === "assistant"
              && !!message.metadata?.intake_card_request
              && latestIntakeCardId != null
              && message.id !== latestIntakeCardId
            }
            recommendationsCardSuperseded={
              message.role === "assistant"
              && !!message.metadata?.recommendations
              && latestRecommendationsCardId != null
              && message.id !== latestRecommendationsCardId
            }
            planContinueHidden={
              message.role === "assistant" && setupCardsWithReply.has(message.id)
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
            onStartPlanning={onStartPlanning}
            isPlanning={isPlanning}
          />
        ))}
        {(ackContent || streamingContent || streamingPromptForChoice || streamingPlanData || streamingPlanPending) && (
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
                ...(streamingPromptForChoice && { prompt_for_choice: streamingPromptForChoice }),
                // streamingPlanPending fires on the plan_pending SSE event,
                // BEFORE plan_document lands. We tag the streaming bubble so
                // CampaignLinkCard renders the loading skeleton at the top —
                // the user sees the anchor from the start of the message
                // instead of a dead cursor while the articulator runs.
                ...(streamingPlanPending && !streamingPlanData?.campaign_entity_id && {
                  plan_pending: true,
                }),
                ...(streamingPlanData?.plan_id && {
                  plan_id: streamingPlanData.plan_id,
                  plan_data: streamingPlanData.plan_data,
                  // Once plan_document SSE lands, swap the skeleton for the
                  // real (clickable) card by surfacing campaign_entity_id.
                  ...(streamingPlanData.campaign_entity_id && {
                    campaign_entity_id: streamingPlanData.campaign_entity_id,
                    campaign_name: streamingPlanData.campaign_name,
                  }),
                }),
              },
            }}
            isStreaming={!!streamingContent && !streamingPromptForChoice}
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
      {isLoading && (pipelineSteps?.length > 0 || (!streamingContent && !streamingPromptForChoice)) && (
        <ChatMessage key="thinking" isThinking thinkingStep={thinkingStep} thinkingContent={thinkingContent} pipelineSteps={pipelineSteps} />
      )}
    </div>
  );
}
