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

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", streamingPromptForChoice = null, thinkingStep, thinkingContent, pipelineSteps, variant, conversationId, onRefetchMessages, onRejectWithFollowUp, onSendMessage, onProductSelectionConfirm, hasAudienceTypeSelected, hasProductImagesSelected, productImagesSelectionStatus = "pending", optimisticProductImagesResolved = false, hasBudgetAndObjective, onProductImagesChoiceSelected }) {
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

  const handleChoiceSelected = useCallback((messageId) => {
    setHiddenChoiceMessageIds((prev) => new Set(prev).add(messageId));
  }, []);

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

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingContent, streamingPromptForChoice, thinkingContent]);

  return (
    <div ref={containerRef} className="min-h-0 overflow-y-auto space-y-4 px-1 pt-4 pb-12">
        {messages.map((message) => (
          <ChatMessage
            key={message.id}
            message={message}
            variant={variant}
            conversationId={conversationId}
            isLatestPendingMessage={message.role === "assistant" && message.id === latestPendingId}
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
          />
        ))}
        {streamingContent && (
          <ChatMessage
            key="streaming"
            message={{
              id: "streaming",
              role: "assistant",
              content: streamingContent,
              ...(streamingPromptForChoice && { metadata: { prompt_for_choice: streamingPromptForChoice } }),
            }}
            isStreaming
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
          />
        )}
      {isLoading && (pipelineSteps?.length > 0 || !streamingContent) && (
        <ChatMessage key="thinking" isThinking thinkingStep={thinkingStep} thinkingContent={thinkingContent} pipelineSteps={pipelineSteps} />
      )}
    </div>
  );
}
