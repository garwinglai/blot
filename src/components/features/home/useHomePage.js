"use client";

import { useState, useRef, useCallback } from "react";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";

export default function useHomePage(conversationId = null) {
  const messagesEndRef = useRef(null);

  const { userName } = useUser();
  const { assets, uploadFile } = useAssets();
  const { brandKit } = useBrandKit();
  const { integrations } = useIntegrations();

  const {
    conversations,
    currentId,
    createConversation,
    navigateToConversation,
    selectConversation,
    deleteConversation,
    deleteAllConversations,
    resetConversation,
  } = useConversations(conversationId);

  const {
    messages,
    conversationData,
    isLoading,
    isFetchingConversation,
    streamingContent,
    streamingPromptForChoice,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    activePlanId,
    streamingPlanData,
    sendMessage,
    clearError,
    refetchMessages,
    intakeActive,
    intakeQuestions,
    intakeInitialAnswers,
    intakeCancelled,
    submitIntakeAnswers,
    reviseIntake,
    cancelIntake,
  } = useChat(currentId);

  const [showLibrary, setShowLibrary] = useState(false);
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  const [pendingMessage, setPendingMessage] = useState(null);
  const [usageCapModal, setUsageCapModal] = useState({ open: false, used: 0, cap: 0 });

  const handleNewChat = useCallback(() => {
    setPendingMessage(null);
    setPrefillText(null);
    setShowLibrary(false);
    resetConversation();
  }, [resetConversation]);

  const handleSend = useCallback(
    async (content, mentions, model, _aspectRatio, _layoutId, imageUrls = [], _agentType = null, extraMetadata = null, contextImageUrl = null) => {
      if (!currentId) setPendingMessage(content);
      try {
        let convId = currentId;
        if (!convId) {
          const newConv = await createConversation({ navigate: false });
          if (!newConv) {
            setPendingMessage(null);
            return;
          }
          convId = newConv.id;
          navigateToConversation(convId);
        }
        setPendingMessage(null);
        const extraBody = contextImageUrl ? { contextImageUrl } : undefined;
        if (convId) await sendMessage(content, mentions, convId, model, _aspectRatio, _layoutId, imageUrls, null, extraMetadata, extraBody);
      } catch (err) {
        if (err?.type === "daily_limit_reached") {
          setUsageCapModal({ open: true, used: err.used || 0, cap: err.cap || 0 });
        }
      } finally {
        setPendingMessage(null);
      }
    },
    [currentId, createConversation, navigateToConversation, sendMessage]
  );

  /** Called when user rejects an approval card; sends follow-up so AI acknowledges and asks what else. */
  const handleRejectWithFollowUp = useCallback((message = "No thanks, I'll pass on this.") => {
    if (currentId) {
      handleSend(message, {}, null, null, null, []);
    }
  }, [currentId, handleSend]);

  const handleSelectConversation = useCallback(
    (id) => {
      selectConversation(id);
      setShowLibrary(false);
    },
    [selectConversation]
  );

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const displayMessages =
    pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  const footerProps = {
    conversations,
    showBrandKit,
    brandKit,
    assets,
    onUploadFile: uploadFile,
    onToggleLibrary: () => setShowLibrary(true),
    onToggleBrandKit: () => setShowBrandKit((v) => !v),
    onCloseBrandKit: () => setShowBrandKit(false),
  };

  return {
    messagesEndRef,
    clearError,
    displayMessages,
    streamingContent,
    streamingPromptForChoice,
    thinkingContent,
    thinkingStep,
    pipelineSteps,
    isLoading,
    isFetchingConversation,
    messages,
    hasActiveConversation,
    showLoading,
    effectiveThinkingStep,
    currentId,
    error,
    prefillText,
    setPrefillText,
    setPendingMessage,
    handleSend,
    handleNewChat,
    handleSelectConversation,
    showLibrary,
    setShowLibrary,
    deleteConversation,
    deleteAllConversations,
    refetchMessages,
    handleRejectWithFollowUp,
    conversationData,
    activePlanId,
    streamingPlanData,
    intakeActive,
    intakeQuestions,
    intakeInitialAnswers,
    intakeCancelled,
    submitIntakeAnswers,
    reviseIntake,
    cancelIntake,
    footerProps,
    userName,
    assets,
    integrations,
    conversations,
    usageCapModal,
    closeUsageCapModal: () => setUsageCapModal({ open: false, used: 0, cap: 0 }),
  };
}
