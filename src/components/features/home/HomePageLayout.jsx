"use client";

import { useEffect, useCallback, useState } from "react";
import { AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { extractImagesFromMessages } from "@/lib/utils/extractImagesFromMessages";
import { ChatInput } from "@/components/features/chat";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeFooter from "./HomeFooter";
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
  refetchMessages,
}) {
  const { workingImages, draftImages, clearWorkspace, syncImagesFromHistory } = useImageWorkspace();
  const { register } = useHomeNav();
  const hasImages = workingImages.length > 0 || draftImages.length > 0;

  const wrappedHandleSend = useCallback(
    async (content, mentions, model, ar, layoutId, imageUrls = []) => {
      await handleSend(content, mentions, model, ar, layoutId, imageUrls);
    },
    [handleSend]
  );

  // Sync workspace from message history when conversation loads or switches
  useEffect(() => {
    if (!currentId) {
      syncImagesFromHistory?.([]);
      return;
    }
    if (!isFetchingConversation) {
      const fromMessages = extractImagesFromMessages(messages || []);
      const mentionedIds = new Set();
      for (const m of messages || []) {
        for (const id of m?.metadata?.mentions?.assets || []) {
          if (id) mentionedIds.add(id);
        }
      }
      const fromMentions =
        assets?.filter((a) => a?.url && mentionedIds.has(a.id)).map((a) => ({ id: a.id, url: a.url, name: a.name || "Asset" })) || [];
      const seen = new Set(fromMessages.map((i) => i.url));
      const merged = [...fromMessages];
      for (const img of fromMentions) {
        if (img?.url && !seen.has(img.url)) {
          seen.add(img.url);
          merged.push(img);
        }
      }
      syncImagesFromHistory?.(merged);
    }
  }, [currentId, isFetchingConversation, messages, assets, syncImagesFromHistory]);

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
      clearWorkspace?.();
      handleNewChat();
      setHomeResetKey((k) => k + 1);
    };
    const unregister = register?.(wrapped);
    return () => unregister?.();
  }, [register, handleNewChat, clearWorkspace]);

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel />}
        middlePanel={<ImageWorkspacePanel assets={assets} />}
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
                  {...footerProps}
                />
              ) : (
                <div key={`active-${homeResetKey}`} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                  {/* Content area: ChatHistory when in conversation */}
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <ActiveView
                      messages={displayMessages}
                      isLoading={showLoading}
                      streamingContent={streamingContent}
                      thinkingStep={effectiveThinkingStep}
                      thinkingContent={thinkingContent}
                      pipelineSteps={pipelineSteps}
                      conversationId={currentId}
                      messagesEndRef={messagesEndRef}
                      onRefetchMessages={refetchMessages}
                    />
                  </div>

                  {/* Fixed bottom: ChatInput + Footer when in conversation */}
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
                        />
                        <HomeFooter
                          hasActiveConversation
                          showSuggestivePrompts={!hasImages}
                          onSelectPrompt={(text) => setPrefillText(text)}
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
        showMiddle={hasImages}
      />
    </div>
  );
}
