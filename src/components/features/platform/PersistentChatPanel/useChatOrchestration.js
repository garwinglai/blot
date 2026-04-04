"use client";

import { useEffect, useCallback, useState, useMemo, useRef, } from "react";
import { useParams } from "next/navigation";
import { useUser, useAssets, useChat, useConversations, useIntegrations, useProducts } from "@/hooks";
import { usePlan } from "@/hooks/usePlan";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useHomeScroll } from "@/components/features/home/useHomeScroll";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";

/**
 * Orchestrates conversation lifecycle: hooks, state derivation, handlers.
 * Keeps PersistentChatPanel as a thin render shell.
 */
export function useChatOrchestration() {
  const params = useParams();
  const idSegments = params?.id;
  const conversationId = Array.isArray(idSegments) ? idSegments[0] ?? null : null;

  const messagesEndRef = useRef(null);
  // Callback ref so useHomeScroll re-attaches its scroll listener when ActiveView mounts
  const [scrollContainerEl, setScrollContainerEl] = useState(null);
  const { userName } = useUser();
  const { assets, uploadFile } = useAssets();
  const { integrations } = useIntegrations();
  const { products } = useProducts();
  const { activePanel, panelData, newChatSignal } = useWorkspace();
  const newChatSignalRef = useRef(newChatSignal);

  const {
    conversations, currentId, createConversation, navigateToConversation,
    selectConversation, deleteConversation, deleteAllConversations, resetConversation,
    refresh, isLoading: isConversationsLoading,
  } = useConversations(conversationId);

  const {
    messages, conversationData, isLoading, isFetchingConversation,
    streamingContent, streamingPromptForChoice, thinkingStep, thinkingContent,
    pipelineSteps, error, activePlanId, streamingPlanData,
    sendMessage, clearError, refetchMessages,
    intakeActive, intakeQuestions, intakeInitialAnswers, intakeSuggestedAnswers, intakeCancelled,
    intakePaused, intakeResumeStep, submitIntakeAnswers, reviseIntake, cancelIntake, pauseIntakeForChat, resumeIntake,
    trackIntakeProgress, latestPlanMessageId, planRevising, updateMessagePlanData,
  } = useChat(currentId);

  const [showLibrary, setShowLibrary] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  const [pendingMessage, setPendingMessage] = useState(null);
  const [usageCapModal, setUsageCapModal] = useState({ open: false, used: 0, cap: 0 });
  const [centerView, setCenterView] = useState("chat");
  const [homeResetKey, setHomeResetKey] = useState(0);
  const [optimisticProductImagesResolved, setOptimisticProductImagesResolved] = useState(false);
  const [welcomeFlow, setWelcomeFlow] = useState(false);

  // Detect first entry after onboarding (one-time)
  useEffect(() => {
    try {
      if (sessionStorage.getItem("blot:welcomeFlow") === "true") {
        sessionStorage.removeItem("blot:welcomeFlow");
        setWelcomeFlow(true);
      }
    } catch {}
  }, []);

  function displayMessages() {
    return pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
  }

  const chatImages = useMemo(() => {
    const fromMessages = extractImagesFromMessages(displayMessages(), assets);
    // When intake is paused, merge images the user selected so ChatImageRow stays in sync
    const pausedImages = intakePaused?.answers?.products?.selectedImages;
    if (!pausedImages?.length) return fromMessages;
    const seen = new Set(fromMessages.map((i) => i.url));
    const extras = pausedImages
      .filter((i) => i.url && !seen.has(i.url))
      .map((i) => ({ id: i.id, url: i.url, name: i.name || "Product" }));
    return extras.length ? [...fromMessages, ...extras] : fromMessages;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, pendingMessage, assets, intakePaused]);

  const resolvedPlanId = activePlanId || conversationData?.conversation?.metadata?.active_plan_id || null;
  const { plan, isLoading: isPlanLoading, error: planError, updatePlan, approvePlan, pushToMeta, mutate: mutatePlan } = usePlan(resolvedPlanId);

  const handlePlanUpdate = useCallback(async (updates, options) => {
    const updatedPlan = await updatePlan(updates, options);
    if (updatedPlan?.plan_data && resolvedPlanId) {
      updateMessagePlanData(resolvedPlanId, updatedPlan.plan_data);
    }
    return updatedPlan;
  }, [updatePlan, resolvedPlanId, updateMessagePlanData]);

  const bp = conversationData?.conversation?.metadata?.business_profile;
  const hasProductImages = Array.isArray(bp?.productImages) && bp.productImages.length > 0;
  const hasAudienceTypeSelected = Boolean(bp?.audienceType);
  const hasProductImagesSelected = Boolean(bp?.hasNoImages || hasProductImages);
  const productImagesSelectionStatus = bp?.hasNoImages ? "no_images" : hasProductImages ? "has_images" : "pending";
  const hasBudgetAndObjective = (bp?.budgetCents ?? bp?.budgetAmount) > 0;

  // Optimistically update SWR plan cache when revision updates the same plan in-place
  useEffect(() => {
    if (streamingPlanData?.plan_id && streamingPlanData.plan_id === resolvedPlanId) {
      mutatePlan((prev) => prev ? { ...prev, plan_data: { ...prev.plan_data, ...streamingPlanData } } : prev, true);
    }
  }, [streamingPlanData, resolvedPlanId, mutatePlan]);

  useEffect(() => { setCenterView("chat"); }, [currentId]);
  useEffect(() => { setOptimisticProductImagesResolved(false); }, [currentId]);
  useEffect(() => {
    if (productImagesSelectionStatus === "has_images") setOptimisticProductImagesResolved(false);
  }, [productImagesSelectionStatus]);

  const handleNewChat = useCallback(() => {
    setPendingMessage(null);
    setPrefillText(null);
    setShowLibrary(false);
    setCenterView("chat");
    resetConversation();
    setHomeResetKey((k) => k + 1);
  }, [resetConversation]);

  const handleDeleteConversation = useCallback(async (id) => {
    const isDeletingCurrent = currentId === id;
    const result = await deleteConversation(id);
    if (result && isDeletingCurrent) {
      setPendingMessage(null);
      setPrefillText(null);
      setShowLibrary(false);
      setCenterView("chat");
      setHomeResetKey((k) => k + 1);
    }
    return result;
  }, [currentId, deleteConversation]);

  const handleDeleteAllConversations = useCallback(async () => {
    const result = await deleteAllConversations();
    if (result) {
      setPendingMessage(null);
      setPrefillText(null);
      setShowLibrary(false);
      setCenterView("chat");
      setHomeResetKey((k) => k + 1);
    }
    return result;
  }, [deleteAllConversations]);

  useEffect(() => {
    if (newChatSignal !== newChatSignalRef.current) {
      newChatSignalRef.current = newChatSignal;
      handleNewChat();
    }
  }, [newChatSignal, handleNewChat]);

  const handleSend = useCallback(
    async (content, mentions, model, _ar, _layoutId, imageUrls = [], _agentType = null, _suggestion = null, extraMetadata = null, contextImageUrl = null) => {
      const wasNew = !currentId;
      if (!currentId) setPendingMessage(content);
      if (imageUrls?.length > 0) setOptimisticProductImagesResolved(true);
      try {
        let convId = currentId;
        if (!convId) {
          const newConv = await createConversation({ navigate: false });
          if (!newConv) { setPendingMessage(null); return; }
          convId = newConv.id;
          navigateToConversation(convId);
        }
        setPendingMessage(null);
        const pageContext = activePanel ? { panel: activePanel, ...panelData } : undefined;
        const extraBody = { ...(contextImageUrl ? { contextImageUrl } : {}), ...(pageContext ? { pageContext } : {}) };
        if (convId) await sendMessage(content, mentions, convId, model, _ar, _layoutId, imageUrls, null, extraMetadata, Object.keys(extraBody).length ? extraBody : undefined);
        if (wasNew) setTimeout(() => refresh(), 500);
      } catch (err) {
        if (err?.type === "daily_limit_reached") {
          setUsageCapModal({ open: true, used: err.used || 0, cap: err.cap || 0 });
        }
      } finally {
        setPendingMessage(null);
      }
    },
    [currentId, createConversation, navigateToConversation, sendMessage, activePanel, panelData, refresh]
  );

  const handleRejectWithFollowUp = useCallback((message = "No thanks, I'll pass on this.") => {
    if (currentId) handleSend(message, {}, null, null, null, []);
  }, [currentId, handleSend]);

  const handleSelectConversation = useCallback((id) => {
    selectConversation(id);
    setShowLibrary(false);
  }, [selectConversation]);

  const handleSendQuickReply = useCallback(
    (text, extraMeta) => handleSend(text, {}, null, null, null, [], null, null, extraMeta),
    [handleSend]
  );

  const handleConfirmProductSelection = useCallback(
    (selectedUrls) => handleSend("Continue with selected images", {}, null, null, null, selectedUrls),
    [handleSend]
  );

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const msgs = displayMessages();
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  useHomeScroll({ displayMessages: msgs, streamingContent, thinkingContent, isLoading, isFetchingConversation, messages, messagesEndRef, scrollContainerEl, conversationId: currentId });

  const handleViewPlan = useCallback(() => setCenterView("plan"), []);

  return {
    // Identity & assets
    userName, assets, uploadFile, integrations, products, activePanel,
    // Conversation state
    conversations, currentId, isConversationsLoading,
    conversationCount: conversations.length,
    hasActiveConversation, msgs, showLoading, chatImages,
    // Chat streaming
    streamingContent, streamingPromptForChoice, effectiveThinkingStep, thinkingContent,
    pipelineSteps, error, clearError, streamingPlanData, messagesEndRef, scrollContainerRef: setScrollContainerEl,
    // Plan
    plan, isPlanLoading, planError, updatePlan: handlePlanUpdate, approvePlan, pushToMeta, mutatePlan, latestPlanMessageId, planRevising,
    // Business profile derivations
    hasAudienceTypeSelected, hasProductImagesSelected, productImagesSelectionStatus,
    optimisticProductImagesResolved, hasBudgetAndObjective,
    // Intake
    intakeActive, intakeQuestions, intakeInitialAnswers, intakeSuggestedAnswers, intakeCancelled,
    intakePaused, intakeResumeStep, submitIntakeAnswers, reviseIntake, cancelIntake, pauseIntakeForChat, resumeIntake, trackIntakeProgress,
    // Handlers
    handleSend, handleNewChat, handleSelectConversation, handleRejectWithFollowUp,
    handleSendQuickReply, handleConfirmProductSelection, handleViewPlan, refetchMessages,
    // UI state
    showLibrary, setShowLibrary, prefillText, setPrefillText,
    usageCapModal, setUsageCapModal, centerView, setCenterView, homeResetKey,
    deleteConversation: handleDeleteConversation, deleteAllConversations: handleDeleteAllConversations,
    isLoading,
    welcomeFlow, setWelcomeFlow,
  };
}
