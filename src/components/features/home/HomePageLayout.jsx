"use client";

import { useEffect, useCallback } from "react";
import { AnimatePresence } from "motion/react";
import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import ImageWorkspacePanel from "./ImageWorkspace";
import { useHomeScroll } from "./useHomeScroll";

export default function HomePageLayout({
  messagesEndRef,
  clearError,
  displayMessages,
  streamingContent,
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
}) {
  const { workingImages, draftImages, clearWorkspace, syncImagesFromHistory } = useImageWorkspace();
  const { register } = useHomeNav();
  const hasImages = workingImages.length > 0 || draftImages.length > 0;

  const wrappedHandleSend = useCallback(
    async (content, mentions, model, ar, imageUrls = []) => {
      await handleSend(content, mentions, model, ar, imageUrls);
    },
    [handleSend]
  );

  // Sync workspace from message history when conversation loads or switches (not on every message update)
  useEffect(() => {
    if (!currentId) {
      syncImagesFromHistory?.([]);
      return;
    }
    if (!isFetchingConversation) {
      const images = extractImagesFromMessages(messages || []);
      syncImagesFromHistory?.(images);
    }
  }, [currentId, isFetchingConversation, messages, syncImagesFromHistory]);

  useHomeScroll({
    displayMessages,
    streamingContent,
    thinkingContent,
    isLoading,
    isFetchingConversation,
    messages,
    messagesEndRef,
  });

  useEffect(() => {
    const wrapped = () => {
      clearWorkspace?.();
      handleNewChat();
    };
    const unregister = register?.(wrapped);
    return () => unregister?.();
  }, [register, handleNewChat, clearWorkspace]);

  const commonViewProps = {
    assets,
    integrations,
    onNewChat: handleNewChat,
    showSuggestivePrompts: !hasImages,
    compact: hasImages,
    ...footerProps,
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel />}
        middlePanel={<ImageWorkspacePanel assets={assets} />}
        rightPanel={
          <AnimatePresence mode="wait" initial={false}>
            {!hasActiveConversation ? (
              <IdleView
                userName={userName}
                prefillText={prefillText}
                onPrefillConsumed={() => setPrefillText(null)}
                disabled={isLoading}
                onSubmit={wrappedHandleSend}
                onSelectPrompt={(text) => setPrefillText(text)}
                {...commonViewProps}
              />
            ) : (
              <ActiveView
                messages={displayMessages}
                isLoading={showLoading}
                streamingContent={streamingContent}
                thinkingStep={effectiveThinkingStep}
                thinkingContent={thinkingContent}
                pipelineSteps={pipelineSteps}
                conversationId={currentId}
                messagesEndRef={messagesEndRef}
                error={error}
                onClearError={clearError}
                onSubmit={wrappedHandleSend}
                {...commonViewProps}
                hasActiveConversation
              />
            )}
          </AnimatePresence>
        }
        showMiddle={hasImages}
      />
    </div>
  );
}
