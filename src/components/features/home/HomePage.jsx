"use client";

import { useState, useRef, useEffect } from "react";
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
  const messagesEndRef = useRef(null);

  const {
    conversations, currentId, createConversation, navigateToConversation,
    selectConversation, deleteConversation, resetConversation,
  } = useConversations(conversationId);

  const { register } = useHomeNav();
  useEffect(() => {
    register?.(resetConversation);
    return () => register?.(null);
  }, [register, resetConversation]);

  const {
    messages, conversationData, isLoading, isFetchingConversation,
    streamingContent, thinkingStep, thinkingContent, error, sendMessage, clearMessages, clearError,
  } = useChat(currentId);

  const { integrations } = useIntegrations();

  const hasActiveConversation = currentId && (
    messages.length > 0 || isFetchingConversation ||
    conversationData?.messages?.length > 0 || streamingContent || isLoading || isSending
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, streamingContent, thinkingContent]);

  const handleSend = async (content, mentions, model, imageModel, aspectRatio) => {
    setIsSending(true);
    try {
      let convId = currentId;
      if (!convId) {
        const newConv = await createConversation({ navigate: false });
        if (!newConv) return;
        convId = newConv.id;
        navigateToConversation(convId);
      }
      if (convId) {
        await sendMessage(content, mentions, convId, model, imageModel, aspectRatio);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleSelectConversation = (id) => {
    selectConversation(id);
    setShowLibrary(false);
  };

  // ── Idle state: greeting + input centered on page ──
  if (!hasActiveConversation) {
    return (
      <div className="fixed top-16 left-0 right-0 bottom-0 flex flex-col items-center justify-center bg-paper px-6">
        <div className="w-full max-w-2xl">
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
              onNewChat={resetConversation}
              onSelectPrompt={(text) => setPrefillText(text)}
            />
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

  // ── Active conversation: messages scrollable, input pinned to bottom ──
  return (
    <div className="fixed top-16 left-0 right-0 bottom-0 flex flex-col bg-paper overflow-hidden">
      {/* Top fade */}
      <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />

      {/* Scrollable messages */}
      <div className="flex-1 overflow-y-auto px-6">
        <div className="w-full max-w-2xl mx-auto pt-8 pb-4">
          <ChatHistory
            messages={messages}
            isLoading={isLoading || isFetchingConversation}
            streamingContent={streamingContent}
            thinkingStep={thinkingStep}
            thinkingContent={thinkingContent}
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
              onNewChat={resetConversation}
            />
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
