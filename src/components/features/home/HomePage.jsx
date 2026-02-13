"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { AnimatePresence } from "motion/react";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";
import { useHomeNav } from "@/contexts/HomeNavContext";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeChatLibrary from "./HomeChatLibrary";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import { useHomeScroll } from "./useHomeScroll";

export default function HomePage({ conversationId = null }) {
  const messagesEndRef = useRef(null);
  const { userName } = useUser();
  const { assets } = useAssets();
  const { brandKit } = useBrandKit();
  const { integrations } = useIntegrations();

  const [showLibrary, setShowLibrary] = useState(false);
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  const [pendingMessage, setPendingMessage] = useState(null);

  const {
    conversations,
    currentId,
    createConversation,
    navigateToConversation,
    selectConversation,
    deleteConversation,
    resetConversation,
  } = useConversations(conversationId);

  const {
    messages,
    isLoading,
    isFetchingConversation,
    streamingContent,
    thinkingStep,
    thinkingContent,
    pipelineSteps,
    error,
    sendMessage,
    clearError,
  } = useChat(currentId);

  const handleNewChat = useCallback(() => {
    setPendingMessage(null);
    resetConversation();
  }, [resetConversation]);

  const { register } = useHomeNav();
  useEffect(() => {
    const unregister = register?.(handleNewChat);
    return () => unregister?.();
  }, [register, handleNewChat]);

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const displayMessages =
    pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  useHomeScroll({
    displayMessages,
    streamingContent,
    thinkingContent,
    isLoading,
    isFetchingConversation,
    messages,
    messagesEndRef,
  });

  const handleSend = useCallback(
    async (content, mentions, model, _aspectRatio, imageUrls = []) => {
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
        if (convId) await sendMessage(content, mentions, convId, model, _aspectRatio, imageUrls);
      } finally {
        setPendingMessage(null);
      }
    },
    [currentId, createConversation, navigateToConversation, sendMessage]
  );

  const handleSelectConversation = useCallback(
    (id) => {
      selectConversation(id);
      setShowLibrary(false);
    },
    [selectConversation]
  );

  const footerProps = {
    conversations,
    showBrandKit,
    brandKit,
    assets,
    onToggleLibrary: () => setShowLibrary(true),
    onToggleBrandKit: () => setShowBrandKit((v) => !v),
    onCloseBrandKit: () => setShowBrandKit(false),
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel />}
        rightPanel={
          <AnimatePresence mode="wait" initial={false}>
            {!hasActiveConversation ? (
              <IdleView
                userName={userName}
                prefillText={prefillText}
                onPrefillConsumed={() => setPrefillText(null)}
                assets={assets}
                integrations={integrations}
                disabled={isLoading}
                onSubmit={handleSend}
                onNewChat={handleNewChat}
                onSelectPrompt={(text) => setPrefillText(text)}
                {...footerProps}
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
                onSubmit={handleSend}
                assets={assets}
                integrations={integrations}
                onNewChat={handleNewChat}
                {...footerProps}
              />
            )}
          </AnimatePresence>
        }
      />

      <HomeChatLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        conversations={conversations}
        onSelect={handleSelectConversation}
        onDelete={deleteConversation}
      />
    </div>
  );
}
