"use client";

import { useEffect, useCallback, useMemo, useState, useRef } from "react";
import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { getConversationImages } from "@/lib/utils/extractImagesFromMessages";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { ChatInput } from "@/components/features/chat";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeFooter from "./HomeFooter";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import FloatingImagePanel, { useFloatingImagePanel } from "./FloatingImagePanel";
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
}) {
  const {
    workingImages, displayImages, addImage, syncDraftImages,
    syncImagesFromHistory, clearAll, focusImage, focusedImage, focusedId,
    isExpanded, setIsExpanded,
  } = useFloatingImagePanel();
  const { register } = useHomeNav();

  // Keep panel visible whenever conversation has images (workspace or in messages)
  const conversationHasImages = useMemo(() => {
    if (!currentId && !displayMessages?.length) return false;
    const msgs = conversationData?.messages ?? displayMessages ?? messages ?? [];
    return getConversationImages(conversationData?.conversation ?? {}, msgs, assets).length > 0;
  }, [currentId, conversationData, displayMessages, messages, assets]);

  // Use displayImages so panel visibility and content stay in sync
  const hasImages = displayImages.length > 0 || conversationHasImages;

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

  const wrappedHandleSend = useCallback(
    async (content, mentions, model, ar, layoutId, imageUrls = []) => {
      if (imageUrls?.length > 0) setOptimisticProductImagesResolved(true);
      await handleSend(content, mentions, model, ar, layoutId, imageUrls);
    },
    [handleSend]
  );

  const handleSendQuickReply = useCallback(
    (text) => wrappedHandleSend(text, {}, null, null, null, []),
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
      // Only clear when already empty – avoids wiping images user just added during send
      // (addImage runs before navigate; currentId stays null until after createConversation)
      if (workingImages.length === 0) {
        syncImagesFromHistory?.([]);
      }
      setLastLoadedConvId(null);
      return;
    }
    if (!isFetchingConversation && conversationData?.conversation?.id === currentId) {
      // Prefer local messages when DB has none (optimistic user message with image_urls not yet persisted)
      const msgs =
        (conversationData?.messages?.length > 0 ? conversationData.messages : null) ??
        displayMessages ??
        messages ??
        [];
      const list = getConversationImages(conversationData.conversation, msgs, assets);
      const isFirstLoad = lastLoadedConvId !== currentId;
      // Don't overwrite with empty on first load (preserves images user added before first persist)
      if (list.length > 0 || !isFirstLoad) {
        syncImagesFromHistory?.(list);
      }
      setLastLoadedConvId(currentId);
    }
  }, [currentId, isFetchingConversation, conversationData, displayMessages, messages, assets, workingImages.length, syncImagesFromHistory, lastLoadedConvId]);

  // Persist workspace images when they change (debounced). Only after we've loaded this conversation.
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

  const [homeResetKey, setHomeResetKey] = useState(0);

  useEffect(() => {
    const wrapped = () => {
      clearAll?.();
      clearError?.();
      handleNewChat();
      setHomeResetKey((k) => k + 1);
    };
    const unregister = register?.(wrapped);
    return () => unregister?.();
  }, [register, handleNewChat, clearAll, clearError]);

  const expandedPanelWidth = hasImages && isExpanded ? 340 : 0;

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden relative">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel />}
        expandedPanelWidth={expandedPanelWidth}
        rightPanel={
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
                  showSuggestivePrompts={!hasImages}
                  compact={hasImages}
                  onAddImage={addImage}
                  onSyncDraftImages={syncDraftImages}
                  {...footerProps}
                />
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
                    />
                  </div>

                  <div className="relative flex-shrink-0">
                    <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
                    <div className="bg-paper px-6 pb-6 pt-2">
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
                          disabled={isLoading}
                          onUploadFile={footerProps.onUploadFile}
                          compact={hasImages}
                          onAddImage={addImage}
                          onSyncDraftImages={syncDraftImages}
                        />
                        <HomeFooter
                          hasActiveConversation
                          showSuggestivePrompts={false}
                          {...footerProps}
                          onNewChat={handleNewChat}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </AnimatePresence>
          </div>
        }
      />
      <FloatingImagePanel
        images={displayImages}
        focusedImage={focusedImage}
        focusedId={focusedId}
        isExpanded={isExpanded}
        onFocusImage={focusImage}
        onExpand={() => setIsExpanded(true)}
        onCollapse={() => setIsExpanded(false)}
        onUploadFile={footerProps.onUploadFile}
        onAddImage={addImage}
        assets={assets}
      />
    </div>
  );
}
