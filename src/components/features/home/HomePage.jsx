"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";
import { useHomeNav } from "@/contexts/HomeNavContext";
import { ChatInput, ChatHistory } from "@/components/features/chat";
import HomeGreeting from "./HomeGreeting";
import HomeChatLibrary from "./HomeChatLibrary";
import HomeFooter from "./HomeFooter";

export default function HomePage({ conversationId = null }) {
  const { userName } = useUser();
  const { assets } = useAssets();
  const { brandKit } = useBrandKit();
  const [showLibrary, setShowLibrary] = useState(false);
  const [showBrandKit, setShowBrandKit] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [prefillText, setPrefillText] = useState(null);
  // Pending message: shown instantly before conversation is created
  const [pendingMessage, setPendingMessage] = useState(null);
  const messagesEndRef = useRef(null);
  const wasFetchingRef = useRef(false);

  const {
    conversations, currentId, createConversation, navigateToConversation,
    selectConversation, deleteConversation, resetConversation,
  } = useConversations(conversationId);

  const { register } = useHomeNav();
  const handleReset = useCallback(() => {
    setPendingMessage(null);
    resetConversation();
  }, [resetConversation]);
  useEffect(() => {
    register?.(handleReset);
    return () => register?.(null);
  }, [register, handleReset]);

  const {
    messages, conversationData, isLoading, isFetchingConversation,
    streamingContent, thinkingStep, thinkingContent, pipelineSteps, error, sendMessage, clearMessages, clearError,
  } = useChat(currentId);

  const { integrations } = useIntegrations();

  // Switch to active layout immediately when pendingMessage is set (no waiting for conversation creation)
  const hasActiveConversation = !!pendingMessage || (currentId && (
    messages.length > 0 || isFetchingConversation ||
    conversationData?.messages?.length > 0 || streamingContent || isLoading || isSending
  ));

  // Build display messages: show pending user message until the real optimistic message arrives
  const displayMessages = (pendingMessage && messages.length === 0)
    ? [{ id: "pending-msg", role: "user", content: pendingMessage, created_at: new Date().toISOString() }]
    : messages;

  // Scroll to bottom on new streaming content / messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displayMessages, isLoading, streamingContent, thinkingContent]);

  // Instant scroll to bottom when conversation finishes loading (initial navigation)
  useEffect(() => {
    if (wasFetchingRef.current && !isFetchingConversation && messages.length > 0) {
      // Use rAF to ensure DOM has painted the messages before scrolling
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "instant" });
      });
    }
    wasFetchingRef.current = isFetchingConversation;
  }, [isFetchingConversation, messages]);

  const handleSend = async (content, mentions, model, aspectRatio, imageUrls = []) => {
    setIsSending(true);
    // Immediately capture the message and switch to chat layout (before any async work)
    if (!currentId) {
      setPendingMessage(content);
    }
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
      if (convId) {
        // Clear pending — the optimistic message inside sendMessage takes over
        // (batched in the same React render, so no flash)
        setPendingMessage(null);
        await sendMessage(content, mentions, convId, model, aspectRatio, imageUrls);
      }
    } catch {
      setPendingMessage(null);
    } finally {
      setPendingMessage(null);
      setIsSending(false);
    }
  };

  const handleSelectConversation = (id) => {
    selectConversation(id);
    setShowLibrary(false);
  };

  // Show thinking indicator during pending phase (before stream starts) or during actual loading
  const showLoading = isLoading || isFetchingConversation || !!pendingMessage;
  const effectiveThinkingStep = pendingMessage && !thinkingStep ? "Thinking" : thinkingStep;

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-paper overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        {!hasActiveConversation ? (
          // ── Idle state: greeting + input centered on page ──
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.08 }}
            className="flex-1 flex flex-col items-center justify-center px-6 overflow-hidden"
          >
            <div className="w-full max-w-2xl min-w-0">
              <HomeGreeting userName={userName} />
              <div className="mt-8">
                <ChatInput
                  onSubmit={handleSend}
                  assets={assets}
                  integrations={integrations}
                  disabled={isLoading}
                  prefillText={prefillText}
                  onPrefillConsumed={() => setPrefillText(null)}
                />
                <HomeFooter
                  hasActiveConversation={false}
                  conversations={conversations}
                  showBrandKit={showBrandKit}
                  brandKit={brandKit}
                  assets={assets}
                  onToggleLibrary={() => setShowLibrary(true)}
                  onToggleBrandKit={() => setShowBrandKit(!showBrandKit)}
                  onCloseBrandKit={() => setShowBrandKit(false)}
                  onNewChat={handleReset}
                  onSelectPrompt={(text) => setPrefillText(text)}
                />
              </div>
            </div>
          </motion.div>
        ) : (
          // ── Active conversation: messages scrollable, input pinned to bottom ──
          <motion.div
            key="active"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex-1 flex flex-col overflow-hidden"
          >
            {/* Top fade */}
            <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />

            {/* Scrollable messages */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden px-6">
              <div className="w-full max-w-2xl mx-auto pt-8 pb-4">
                <ChatHistory
                  messages={displayMessages}
                  isLoading={showLoading}
                  streamingContent={streamingContent}
                  thinkingStep={effectiveThinkingStep}
                  thinkingContent={thinkingContent}
                  pipelineSteps={pipelineSteps}
                />
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Bottom: input pinned */}
            <div className="relative flex-shrink-0">
              <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
              <div className="bg-paper px-6 pb-6 pt-2">
                {error && (
                  <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
                    <p>{error}</p>
                    <button type="button" onClick={clearError} className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors" aria-label="Dismiss error">
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                )}
                <div className="w-full max-w-2xl mx-auto">
                  <ChatInput onSubmit={handleSend} assets={assets} integrations={integrations} disabled={isLoading} />
                  <HomeFooter
                    hasActiveConversation={true}
                    conversations={conversations}
                    showBrandKit={showBrandKit}
                    brandKit={brandKit}
                    assets={assets}
                    onToggleLibrary={() => setShowLibrary(true)}
                    onToggleBrandKit={() => setShowBrandKit(!showBrandKit)}
                    onCloseBrandKit={() => setShowBrandKit(false)}
                    onNewChat={handleReset}
                  />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
