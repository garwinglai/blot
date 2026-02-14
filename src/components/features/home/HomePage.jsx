"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { AnimatePresence } from "motion/react";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { ImageWorkspaceProvider, useImageWorkspace } from "@/contexts/ImageWorkspaceContext";
import IdleView from "./IdleView";
import ActiveView from "./ActiveView";
import HomeChatLibrary from "./HomeChatLibrary";
import HomeTwoPanelLayout from "./HomeTwoPanelLayout";
import HomeAssetsPanel from "./HomeAssetsPanel";
import ImageWorkspacePanel from "./ImageWorkspace";
import { useHomeScroll } from "./useHomeScroll";

export default function HomePage({ conversationId = null }) {
  const messagesEndRef = useRef(null);
  const { userName } = useUser();
  const { assets, uploadFile } = useAssets();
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

  const hasActiveConversation = !!pendingMessage || !!currentId;
  const displayMessages =
    pendingMessage && messages.length === 0
      ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
      : messages;
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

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

  return (
    <ImageWorkspaceProvider>
      <HomePageLayout
        messagesEndRef={messagesEndRef}
        clearError={clearError}
        displayMessages={displayMessages}
        streamingContent={streamingContent}
        thinkingContent={thinkingContent}
        isLoading={isLoading}
        isFetchingConversation={isFetchingConversation}
        messages={messages}
        hasActiveConversation={hasActiveConversation}
        showLoading={showLoading}
        effectiveThinkingStep={effectiveThinkingStep}
        currentId={currentId}
        error={error}
        prefillText={prefillText}
        setPrefillText={setPrefillText}
        setPendingMessage={setPendingMessage}
        handleSend={handleSend}
        handleNewChat={handleNewChat}
        handleSelectConversation={handleSelectConversation}
        showLibrary={showLibrary}
        deleteConversation={deleteConversation}
        footerProps={footerProps}
        userName={userName}
        assets={assets}
        integrations={integrations}
      />
      <HomeChatLibrary
        isOpen={showLibrary}
        onClose={() => setShowLibrary(false)}
        conversations={conversations}
        onSelect={handleSelectConversation}
        onDelete={deleteConversation}
      />
    </ImageWorkspaceProvider>
  );
}

function HomePageLayout({
  messagesEndRef,
  clearError,
  displayMessages,
  streamingContent,
  thinkingContent,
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
  deleteConversation,
  footerProps,
  userName,
  assets,
  integrations,
}) {
  const { workingImages, draftImages, clearWorkspace } = useImageWorkspace();
  const { register } = useHomeNav();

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

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden">
      <HomeTwoPanelLayout
        leftPanel={<HomeAssetsPanel />}
        middlePanel={<ImageWorkspacePanel />}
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
                showSuggestivePrompts={!(workingImages.length > 0 || draftImages.length > 0)}
                compact={workingImages.length > 0 || draftImages.length > 0}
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
                showSuggestivePrompts={!(workingImages.length > 0 || draftImages.length > 0)}
                compact={workingImages.length > 0 || draftImages.length > 0}
                {...footerProps}
              />
            )}
          </AnimatePresence>
        }
        showMiddle={workingImages.length > 0 || draftImages.length > 0}
      />
    </div>
  );
}
