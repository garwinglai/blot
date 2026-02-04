"use client";

import { useState, useRef, useEffect } from "react";
import { CenteredLayout } from "@/components/layout";
import { ClockIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { useUser, useAssets, useBrandKit, useChat, useConversations, useIntegrations } from "@/hooks";
import { ChatInput, ChatHistory } from "@/components/features/chat";
import HomeGreeting from "./HomeGreeting";
import HomeChatLibrary from "./HomeChatLibrary";

export default function HomePage({ conversationId = null }) {
  const { userName } = useUser();
  const { assets } = useAssets();
  const { brandKit } = useBrandKit();
  const [showLibrary, setShowLibrary] = useState(false);
  const [isSending, setIsSending] = useState(false); // Track send state to prevent flash
  const messagesEndRef = useRef(null);

  const {
    conversations,
    currentConversation,
    currentId,
    createConversation,
    navigateToConversation,
    selectConversation,
    deleteConversation,
    clearCurrentConversation,
  } = useConversations(conversationId);

  const { messages, conversationData, isLoading, isFetchingConversation, streamingContent, error, sendMessage, clearMessages, clearError } = useChat(currentId);

  // Fetch user integrations for / mentions
  const { integrations } = useIntegrations();

  // Show active chat view if we have a conversation selected (even while loading or streaming)
  // Include isSending to prevent flash back to greeting during new conversation creation
  // Include conversationData check to bridge the gap between SWR completing and setMessages running
  const hasActiveConversation = currentId && (messages.length > 0 || isFetchingConversation || conversationData?.messages?.length > 0 || streamingContent || isLoading || isSending);

  // Auto-scroll to bottom when messages change or streaming updates
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, streamingContent]);

  const handleSend = async (content, mentions) => {
    setIsSending(true);
    try {
      // Create conversation if first message
      let convId = currentId;
      let isNewConversation = false;
      if (!convId) {
        // Don't navigate yet - wait until message is sent
        const newConv = await createConversation({ navigate: false });
        if (newConv) {
          convId = newConv.id;
          isNewConversation = true;
        }
      }

      if (convId) {
        // Pass convId as third argument to handle new conversation case
        await sendMessage(content, mentions, convId);
        // Now navigate to update the URL (after message is sent and state is stable)
        if (isNewConversation) {
          navigateToConversation(convId);
        }
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleNewChat = () => {
    // Hard navigation to avoid stale props during client-side routing
    window.location.href = "/home";
  };

  const handleSelectConversation = (id) => {
    selectConversation(id);
    setShowLibrary(false);
  };

  // New chat view - greeting and input centered together
  if (!hasActiveConversation) {
    return (
      <CenteredLayout>
        <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
          <div className="w-full max-w-2xl">
            <HomeGreeting userName={userName} />

            <ChatInput
              onSubmit={handleSend}
              assets={assets}
              brandKit={brandKit}
              integrations={integrations}
              disabled={isLoading}
            />

            {/* Previous conversations - bottom left - always reserve space */}
            <div className="flex justify-start mt-3 h-8">
              {conversations.length > 0 && (
                <button
                  onClick={() => setShowLibrary(true)}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all"
                >
                  <ClockIcon className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
              )}
            </div>
          </div>

          <HomeChatLibrary
            isOpen={showLibrary}
            onClose={() => setShowLibrary(false)}
            conversations={conversations}
            onSelect={handleSelectConversation}
            onDelete={deleteConversation}
          />
        </div>
      </CenteredLayout>
    );
  }

  // Active chat view - messages scroll, input fixed at bottom
  // Use fixed positioning to lock page scroll, offset by navbar height (top-16 = 64px)
  return (
    <div className="fixed top-16 left-0 right-0 bottom-0 flex flex-col overflow-hidden bg-paper">
      {/* Top fade gradient */}
      <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />

      {/* Scrollable messages area - this is the ONLY scrollable element */}
      <div className="flex-1 overflow-y-auto px-6 pt-8">
        <div className="w-full max-w-2xl mx-auto pb-4">
          <ChatHistory
            messages={messages}
            isLoading={isLoading || isFetchingConversation}
            streamingContent={streamingContent}
          />
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Bottom fade + input area - fixed at bottom */}
      <div className="relative flex-shrink-0">
        {/* Bottom fade gradient */}
        <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />

        {/* Input container */}
        <div className="relative bg-paper px-6 pb-6 pt-2">
          {/* Error display */}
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

          <div className="w-full max-w-2xl mx-auto">
            <ChatInput
              onSubmit={handleSend}
              assets={assets}
              brandKit={brandKit}
              integrations={integrations}
              disabled={isLoading}
            />

            {/* Footer actions */}
            <div className="flex items-center justify-between mt-3">
              {conversations.length > 0 ? (
                <button
                  onClick={() => setShowLibrary(true)}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate hover:text-ink border border-slate/30 hover:border-slate/50 rounded-md transition-all"
                >
                  <ClockIcon className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
              ) : (
                <div />
              )}
              <button
                onClick={handleNewChat}
                className="text-xs text-slate hover:text-ink transition-colors"
              >
                New conversation
              </button>
            </div>
          </div>
        </div>
      </div>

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
