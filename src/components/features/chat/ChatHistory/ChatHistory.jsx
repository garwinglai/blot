"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { ChatMessage } from "../ChatMessage";
import AgentSwitchCard from "../AgentSwitchCard";
import IntakeQuestionBlock from "../IntakeQuestionBlock";

function getLatestPendingMessageId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "assistant" && m?.metadata?.pending_action) {
      return m.id;
    }
  }
  return null;
}

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", streamingPromptForChoice = null, thinkingStep, thinkingContent, pipelineSteps, variant, conversationId, onRefetchMessages, onRejectWithFollowUp, onSendMessage, onProductSelectionConfirm, hasAudienceTypeSelected, hasProductImagesSelected, productImagesSelectionStatus = "pending", optimisticProductImagesResolved = false, hasBudgetAndObjective, onProductImagesChoiceSelected, agentSuggestion, onDismissAgentSuggestion, onViewPlan, streamingPlanData, intakeActive, intakeInitialAnswers, intakeQuestions, intakeCancelled, onSubmitIntake, onReviseIntake, onCancelIntake, onUploadFile }) {
  const containerRef = useRef(null);
  const latestPendingId = getLatestPendingMessageId(messages);
  const [cascadedPendingAction, setCascadedPendingAction] = useState(null);

  useEffect(() => {
    setCascadedPendingAction(null);
  }, [conversationId]);

  const [hiddenChoiceMessageIds, setHiddenChoiceMessageIds] = useState(() => new Set());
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
    // Find active (unhidden) MC plan_questions messages and hide them
    const activeMCIds = messages.filter(
      (m) => m.role === "assistant" && m.metadata?.prompt_for_choice?.type === "plan_questions" && !hiddenChoiceMessageIds.has(m.id)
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

  // --- Smart auto-scroll: pause when user scrolls up, resume when they return to bottom ---
  const userScrolledRef = useRef(false);
  const isStreamingRef = useRef(false);

  // Keep a live ref so the scroll handler can read the latest streaming state
  isStreamingRef.current = !!(streamingContent || streamingPromptForChoice || thinkingContent || isLoading);

  // Detect user scroll-away vs near-bottom
  const handleScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    // If within 48px of bottom, consider "at bottom" → re-engage auto-scroll
    if (distanceFromBottom <= 48) {
      userScrolledRef.current = false;
    } else if (isStreamingRef.current) {
      // Only mark as user-scrolled-away while content is actively streaming
      userScrolledRef.current = true;
    }
  }, []);

  // Auto-scroll to bottom when new content arrives, unless user scrolled away.
  // Throttled to avoid excessive scroll recalculations during streaming.
  const lastScrollRef = useRef(0);
  useEffect(() => {
    if (userScrolledRef.current) return;
    const now = Date.now();
    if (streamingContent && now - lastScrollRef.current < 100) return;
    lastScrollRef.current = now;
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingContent, streamingPromptForChoice, thinkingContent]);

  // Reset scroll lock when conversation changes or streaming ends after being idle
  useEffect(() => {
    userScrolledRef.current = false;
  }, [conversationId]);

  return (
    <div ref={containerRef} onScroll={handleScroll} className="min-h-0 overflow-y-auto space-y-4 px-1 pt-4 pb-12">
        {messages.map((message, idx) => {
          // Show AgentSwitchCard after the last user message when a suggestion is active
          const isLastUserMessage = message.role === "user" && !messages.slice(idx + 1).some((m) => m.role === "user");
          return (
            <div key={message.id}>
              <ChatMessage
                message={message}
                variant={variant}
                conversationId={conversationId}
                isLatestPendingMessage={message.role === "assistant" && message.id === latestPendingId}
                onRefetchMessages={onRefetchMessages}
                onRejectWithFollowUp={onRejectWithFollowUp}
                onSendMessage={(content, extraMeta) => onSendMessage?.(content, extraMeta)}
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
                intakeActive={intakeActive}
                intakeInitialAnswers={intakeInitialAnswers}
                intakeCancelled={intakeCancelled}
                onSubmitIntake={onSubmitIntake}
                onReviseIntake={onReviseIntake}
                onCancelIntake={onCancelIntake}
                onUploadFile={onUploadFile}
              />
              {isLastUserMessage && agentSuggestion && (
                <AgentSwitchCard
                  suggestedAgentId={agentSuggestion.agentId}
                  reason={agentSuggestion.reason}
                  autoSwitched={agentSuggestion.autoSwitched}
                  onDismiss={onDismissAgentSuggestion}
                />
              )}
            </div>
          );
        })}
        {(streamingContent || streamingPromptForChoice || streamingPlanData) && (
          <ChatMessage
            key="streaming"
            message={{
              id: "streaming",
              role: "assistant",
              content: streamingContent || "",
              metadata: {
                ...(streamingPromptForChoice && { prompt_for_choice: streamingPromptForChoice }),
                ...(streamingPlanData?.plan_id && { plan_id: streamingPlanData.plan_id, plan_data: streamingPlanData.plan_data }),
              },
            }}
            isStreaming={!!streamingContent && !streamingPromptForChoice}
            variant={variant}
            conversationId={conversationId}
            onRefetchMessages={onRefetchMessages}
            onRejectWithFollowUp={onRejectWithFollowUp}
            onSendMessage={(content, extraMeta) => onSendMessage?.(content, extraMeta)}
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
            intakeActive={intakeActive}
            intakeInitialAnswers={intakeInitialAnswers}
            intakeCancelled={intakeCancelled}
            onSubmitIntake={onSubmitIntake}
            onReviseIntake={onReviseIntake}
            onCancelIntake={onCancelIntake}
            onUploadFile={onUploadFile}
          />
        )}
      {isLoading && (pipelineSteps?.length > 0 || (!streamingContent && !streamingPromptForChoice)) && (
        <ChatMessage key="thinking" isThinking thinkingStep={thinkingStep} thinkingContent={thinkingContent} pipelineSteps={pipelineSteps} />
      )}
      {intakeActive && intakeInitialAnswers && (
        <IntakeQuestionBlock
          intakeData={intakeQuestions}
          initialAnswers={intakeInitialAnswers}
          onSubmit={onSubmitIntake}
          onCancel={onCancelIntake}
          onUploadFile={onUploadFile}
          disabled={!onSubmitIntake}
        />
      )}
    </div>
  );
}
