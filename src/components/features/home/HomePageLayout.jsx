"use client";

import { useEffect, useCallback, useMemo, useState, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { getConversationImages } from "@/lib/utils/extractImagesFromMessages";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { useAgent } from "@/contexts/AgentContext";
import { usePlan } from "@/hooks/usePlan";
import { ChatInput } from "@/components/features/chat";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeFooter from "./HomeFooter";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import WorkspacePanel, { useWorkspacePanel } from "./WorkspacePanel";
import PlanBriefView from "./PlanBriefView";
import { useHomeScroll } from "./useHomeScroll";

export default function HomePageLayout({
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
  footerProps,
  userName,
  assets,
  integrations,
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
  lastImageResult,
}) {
  const {
    workingImages, displayImages, addImage, removeImage, markImageSaved,
    syncDraftImages, syncImagesFromHistory, clearAll, focusImage, focusedImage,
    focusedId, isExpanded, setIsExpanded, expand,
  } = useWorkspacePanel();
  const { register } = useHomeNav();
  const { restoreAgent, setAgent, currentAgent } = useAgent();

  // Plan state from conversation metadata or SSE stream
  const resolvedPlanId = activePlanId || conversationData?.conversation?.metadata?.active_plan_id || null;
  const { plan, isLoading: isPlanLoading, error: planError, updatePlan, approvePlan, pushToMeta, mutate: mutatePlan } = usePlan(resolvedPlanId);

  // Center view: 'chat' or 'plan'
  const [centerView, setCenterView] = useState("chat");
  // Reset to chat on conversation change
  useEffect(() => {
    setCenterView("chat");
  }, [currentId]);

  // Restore agent when switching to an existing conversation
  useEffect(() => {
    if (conversationData?.conversation?.metadata) {
      const hasMessages = (conversationData?.messages?.length || 0) > 0;
      restoreAgent(conversationData.conversation.metadata, hasMessages);
    }
  }, [conversationData?.conversation?.id, restoreAgent]);

  // Auto-add edited image to workspace when image_result arrives from SSE
  const lastImageResultRef = useRef(null);
  useEffect(() => {
    if (lastImageResult?.url && lastImageResult.url !== lastImageResultRef.current) {
      lastImageResultRef.current = lastImageResult.url;
      addImage({
        id: `edited-${Date.now()}`,
        url: lastImageResult.url,
        name: `Edited (${lastImageResult.editType || "edit"})`,
        source: "ai_edit",
      });
      expand();
    }
  }, [lastImageResult, addImage, expand]);

  // Keep panel visible whenever conversation has images (workspace or in messages)
  const conversationHasImages = useMemo(() => {
    if (!currentId && !displayMessages?.length) return false;
    const msgs = conversationData?.messages ?? displayMessages ?? messages ?? [];
    return getConversationImages(conversationData?.conversation ?? {}, msgs, assets).length > 0;
  }, [currentId, conversationData, displayMessages, messages, assets]);

  // Use displayImages so panel visibility and content stay in sync
  const hasImages = displayImages.length > 0 || conversationHasImages || !!plan;
  // Draft-only images (typed @ or dropped but not submitted) shouldn't collapse the idle UI
  const hasCommittedImages = workingImages.length > 0 || conversationHasImages || !!plan;

  const bp = conversationData?.conversation?.metadata?.business_profile;
  const hasProductImages = Array.isArray(bp?.productImages) && bp.productImages.length > 0;
  const hasAudienceTypeSelected = Boolean(bp?.audienceType);
  const hasProductImagesSelected = Boolean(bp?.hasNoImages || hasProductImages);
  const productImagesSelectionStatus = bp?.hasNoImages ? "no_images" : hasProductImages ? "has_images" : "pending";
  const hasBudgetAndObjective = (bp?.budgetCents ?? bp?.budgetAmount) > 0;

  const [optimisticProductImagesResolved, setOptimisticProductImagesResolved] = useState(false);

  useEffect(() => {
    setOptimisticProductImagesResolved(false);
  }, [currentId]);

  useEffect(() => {
    if (productImagesSelectionStatus === "has_images") setOptimisticProductImagesResolved(false);
  }, [productImagesSelectionStatus]);

  const [agentSuggestion, setAgentSuggestion] = useState(null);

  const wrappedHandleSend = useCallback(
    async (content, mentions, model, ar, layoutId, imageUrls = [], agentType = null, suggestion = null, extraMetadata = null) => {
      const resolvedAgentType = agentType || currentAgent;
      if (imageUrls?.length > 0) setOptimisticProductImagesResolved(true);
      setAgentSuggestion(suggestion);
      await handleSend(content, mentions, model, ar, layoutId, imageUrls, resolvedAgentType, extraMetadata);
    },
    [handleSend, currentAgent]
  );

  const handleSendQuickReply = useCallback(
    (text, extraMeta) => wrappedHandleSend(text, {}, null, null, null, [], null, null, extraMeta),
    [wrappedHandleSend]
  );

  const handleConfirmProductSelection = useCallback(
    (selectedUrls) => wrappedHandleSend("Continue with selected images", {}, null, null, null, selectedUrls),
    [wrappedHandleSend]
  );

  // Single source of truth: load workspace images from conversation (stored or derived from messages)
  const [lastLoadedConvId, setLastLoadedConvId] = useState(null);
  useEffect(() => {
    if (!currentId) {
      if (workingImages.length === 0) {
        syncImagesFromHistory?.([]);
      }
      setLastLoadedConvId(null);
      return;
    }
    if (!isFetchingConversation && conversationData?.conversation?.id === currentId) {
      const msgs =
        (conversationData?.messages?.length > 0 ? conversationData.messages : null) ??
        displayMessages ??
        messages ??
        [];
      const list = getConversationImages(conversationData.conversation, msgs, assets);
      const isFirstLoad = lastLoadedConvId !== currentId;
      if (list.length > 0 || !isFirstLoad) {
        syncImagesFromHistory?.(list);
      }
      setLastLoadedConvId(currentId);
    }
  }, [currentId, isFetchingConversation, conversationData, displayMessages, messages, assets, workingImages.length, syncImagesFromHistory, lastLoadedConvId]);

  // Persist workspace images when they change (debounced)
  useEffect(() => {
    if (!currentId || lastLoadedConvId !== currentId) return;
    const toPersist = workingImages.map(({ id, url, name, source }) => ({ id, url, name, source }));

    const timer = setTimeout(() => {
      fetch(`/api/conversations/${currentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspace_images: toPersist }),
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [currentId, lastLoadedConvId, workingImages]);

  useHomeScroll({
    displayMessages,
    streamingContent,
    thinkingContent,
    isLoading,
    isFetchingConversation,
    messages,
    messagesEndRef,
  });

  const [appendText, setAppendText] = useState(null);

  const handleSelectImageForChat = useCallback((imageName) => {
    setAppendText(prev => prev ? `${prev} @${imageName}` : `@${imageName}`);
  }, []);

  const handleAppendConsumed = useCallback(() => setAppendText(null), []);

  const handleDeleteWorkspaceImage = useCallback((id) => {
    removeImage(id);
  }, [removeImage]);

  const handleSaveWorkspaceImageToAssets = useCallback(async (img) => {
    if (img.savedToAssets) return;
    if (assets?.some((a) => a.id === img.id || (a.url && a.url === img.url))) return;
    try {
      const res = await fetch(img.url);
      const blob = await res.blob();
      const ext = blob.type?.split("/")?.[1] || "png";
      const fileName = img.name?.includes(".") ? img.name : `${img.name || "image"}.${ext}`;
      const file = new File([blob], fileName, { type: blob.type || "image/png" });
      await footerProps.onUploadFile(file);
      markImageSaved(img.id);
    } catch (err) {
      console.error("[HomePageLayout] Failed to save workspace image:", err);
    }
  }, [footerProps, markImageSaved]);

  const [homeResetKey, setHomeResetKey] = useState(0);

  useEffect(() => {
    const wrapped = () => {
      clearAll?.();
      clearError?.();
      setAgentSuggestion(null);
      setCenterView("chat");
      setAgent("blottie");
      handleNewChat();
      setHomeResetKey((k) => k + 1);
    };
    const unregister = register?.(wrapped);
    return () => unregister?.();
  }, [register, handleNewChat, clearAll, clearError, setAgent]);

  const handleViewPlan = useCallback(() => setCenterView("plan"), []);

  return (
    <div className="h-[calc(100vh-3rem)] flex flex-col bg-paper overflow-hidden relative">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel onSaveWorkspaceImage={handleSaveWorkspaceImageToAssets} />}
        rightPanel={
          <div className="flex flex-1 min-h-0 overflow-hidden gap-3">
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <AnimatePresence mode="wait" initial={false}>
                {!hasActiveConversation ? (
                  <IdleView
                    key={`idle-${homeResetKey}`}
                    userName={userName}
                    prefillText={prefillText}
                    onPrefillConsumed={() => setPrefillText(null)}
                    assets={assets}
                    integrations={integrations}
                    disabled={isLoading}
                    onSubmit={wrappedHandleSend}
                    onUploadFile={footerProps.onUploadFile}
                    onSelectPrompt={(text) => setPrefillText(text)}
                    showSuggestivePrompts={!hasCommittedImages}
                    compact={hasCommittedImages}
                    onAddImage={addImage}
                    onSyncDraftImages={syncDraftImages}
                    appendText={appendText}
                    onAppendConsumed={handleAppendConsumed}
                    workspaceImages={workingImages}
                    {...footerProps}
                  />
                ) : hasActiveConversation && centerView === "plan" ? (
                  plan ? (
                    <PlanBriefView
                      key={`plan-brief-${homeResetKey}`}
                      plan={plan}
                      assets={assets}
                      onBackToChat={() => setCenterView("chat")}
                      onApprove={approvePlan}
                      onPush={pushToMeta}
                      onUpdate={updatePlan}
                    />
                  ) : isPlanLoading ? (
                    <motion.div
                      key="plan-loading"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex-1 flex items-center justify-center"
                    >
                      <div className="text-center space-y-3">
                        <div className="w-6 h-6 border-2 border-sky border-t-transparent rounded-full animate-spin mx-auto" />
                        <p className="text-sm text-slate">Loading your campaign plan…</p>
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="plan-error"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="flex-1 flex items-center justify-center"
                    >
                      <div className="text-center space-y-3">
                        <p className="text-sm text-apricot font-medium">Failed to load campaign plan</p>
                        <p className="text-xs text-slate">{planError?.message || "Plan not found"}</p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => mutatePlan?.()}
                            className="px-3 py-1.5 text-xs font-medium rounded-md bg-sky text-paper hover:bg-sky/90 transition-colors"
                          >
                            Try again
                          </button>
                          <button
                            type="button"
                            onClick={() => setCenterView("chat")}
                            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate/20 text-ink hover:bg-slate/5 transition-colors"
                          >
                            Back to chat
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )
                ) : (
                  <div key={`active-${homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                      <ActiveView
                        messages={displayMessages}
                        isLoading={showLoading}
                        streamingContent={streamingContent}
                        streamingPromptForChoice={streamingPromptForChoice}
                        thinkingStep={effectiveThinkingStep}
                        thinkingContent={thinkingContent}
                        pipelineSteps={pipelineSteps}
                        conversationId={currentId}
                        messagesEndRef={messagesEndRef}
                        onRefetchMessages={refetchMessages}
                        onRejectWithFollowUp={handleRejectWithFollowUp}
                        onSendMessage={handleSendQuickReply}
                        onProductSelectionConfirm={handleConfirmProductSelection}
                        hasAudienceTypeSelected={hasAudienceTypeSelected}
                        hasProductImagesSelected={hasProductImagesSelected}
                        productImagesSelectionStatus={productImagesSelectionStatus}
                        optimisticProductImagesResolved={optimisticProductImagesResolved}
                        hasBudgetAndObjective={hasBudgetAndObjective}
                        agentSuggestion={agentSuggestion}
                        onDismissAgentSuggestion={() => setAgentSuggestion(null)}
                        onViewPlan={handleViewPlan}
                        streamingPlanData={streamingPlanData}
                        intakeActive={intakeActive}
                        intakeInitialAnswers={intakeInitialAnswers}
                        intakeQuestions={intakeQuestions}
                        intakeCancelled={intakeCancelled}
                        onSubmitIntake={submitIntakeAnswers}
                        onReviseIntake={reviseIntake}
                        onCancelIntake={cancelIntake}
                        onUploadFile={footerProps.onUploadFile}
                      />
                    </div>

                    <div className="relative flex-shrink-0">
                      <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
                      <div className="bg-paper px-6 pt-2">
                        {error && (
                          <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
                            <p>{error}</p>
                            <button
                              type="button"
                              onClick={clearError}
                              className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors"
                              aria-label="Dismiss error"
                            >
                              <XMarkIcon className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                        <div className="max-w-2xl mx-auto">
                          <ChatInput
                            onSubmit={wrappedHandleSend}
                            assets={assets}
                            integrations={integrations}
                            disabled={isLoading || intakeActive}
                            isLoading={isLoading}
                            onUploadFile={footerProps.onUploadFile}
                            compact={hasCommittedImages}
                            onAddImage={addImage}
                            onSyncDraftImages={syncDraftImages}
                            prefillText={prefillText}
                            onPrefillConsumed={() => setPrefillText(null)}
                            intakeActive={intakeActive}
                            appendText={appendText}
                            onAppendConsumed={handleAppendConsumed}
                            workspaceImages={workingImages}
                          />
                          <HomeFooter
                            hasActiveConversation
                            showSuggestivePrompts={false}
                            {...footerProps}
                            onNewChat={() => { setAgent("blottie"); handleNewChat(); }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </AnimatePresence>
            </div>
            <WorkspacePanel
              images={workingImages}
              focusedImage={workingImages.find((i) => i.id === focusedId) || workingImages[0]}
              focusedId={focusedId}
              isExpanded={isExpanded && centerView !== "plan"}
              onFocusImage={focusImage}
              onExpand={expand}
              onCollapse={() => setIsExpanded(false)}
              onUploadFile={footerProps.onUploadFile}
              onAddImage={addImage}
              assets={assets}
              hasPlan={!!plan}
              onViewPlan={handleViewPlan}
              onSelectImageForChat={handleSelectImageForChat}
              onDeleteImage={handleDeleteWorkspaceImage}
              onSaveToAssets={handleSaveWorkspaceImageToAssets}
            />
          </div>
        }
      />
    </div>
  );
}
