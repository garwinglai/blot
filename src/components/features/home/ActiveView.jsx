"use client";

import { motion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { ChatInput, ChatHistory } from "@/components/features/chat";
import HomeFooter from "./HomeFooter";

export default function ActiveView({
  messages,
  isLoading,
  streamingContent,
  thinkingStep,
  thinkingContent,
  pipelineSteps,
  conversationId,
  messagesEndRef,
  error,
  onClearError,
  onSubmit,
  assets,
  integrations,
  onNewChat,
  onUploadFile,
  onToggleLibrary,
  showBrandKit,
  brandKit,
  conversations,
  onToggleBrandKit,
  onCloseBrandKit,
  showSuggestivePrompts = true,
  compact = false,
}) {
  return (
    <motion.div
      key="active"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="flex-1 flex flex-col overflow-hidden"
    >
      <div className="absolute top-0 left-0 right-0 h-12 bg-gradient-to-b from-paper to-transparent z-10 pointer-events-none" />

      <div className="flex-1 overflow-y-auto overflow-x-hidden px-6">
        <div className="w-full max-w-2xl mx-auto pt-8 pb-4">
          <ChatHistory
            messages={messages}
            isLoading={isLoading}
            streamingContent={streamingContent}
            thinkingStep={thinkingStep}
            thinkingContent={thinkingContent}
            pipelineSteps={pipelineSteps}
            conversationId={conversationId}
          />
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="relative flex-shrink-0">
        <div className="absolute -top-16 left-0 right-0 h-16 bg-gradient-to-t from-paper to-transparent pointer-events-none" />
        <div className="bg-paper px-6 pb-6 pt-2">
          {error && (
            <div className="max-w-2xl mx-auto px-4 py-2 pr-10 mb-4 text-sm text-apricot bg-apricot/10 rounded-lg relative">
              <p>{error}</p>
              <button
                type="button"
                onClick={onClearError}
                className="absolute top-2 right-2 p-0.5 rounded hover:bg-apricot/20 text-apricot transition-colors"
                aria-label="Dismiss error"
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </div>
          )}
          <div className="max-w-2xl mx-auto">
            <ChatInput
              onSubmit={onSubmit}
              assets={assets}
              integrations={integrations}
              disabled={isLoading}
              onUploadFile={onUploadFile}
              compact={compact}
            />
            <HomeFooter
              hasActiveConversation
              conversations={conversations}
              showBrandKit={showBrandKit}
              brandKit={brandKit}
              assets={assets}
              onToggleLibrary={onToggleLibrary}
              onToggleBrandKit={onToggleBrandKit}
              onCloseBrandKit={onCloseBrandKit}
              onNewChat={onNewChat}
              showSuggestivePrompts={showSuggestivePrompts}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
