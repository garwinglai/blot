"use client";

import { motion } from "motion/react";
import { ChatInput } from "@/components/features/chat";
import { useAgent } from "@/contexts/AgentContext";
import HomeGreeting from "./HomeGreeting";
import HomeFooter from "./HomeFooter";

/**
 * Centered chat block shown on the initial home page (no conversation).
 * Greeting + ChatInput + Footer are centered together as one unit.
 */
export default function IdleView({
  userName,
  prefillText,
  onPrefillConsumed,
  assets,
  integrations,
  disabled,
  onSubmit,
  onUploadFile,
  onToggleLibrary,
  showBrandKit,
  brandKit,
  conversations,
  onToggleBrandKit,
  onCloseBrandKit,
  onSelectPrompt,
  showSuggestivePrompts = true,
  compact = false,
  onAddImage = null,
  onSyncDraftImages = null,
  appendText = null,
  onAppendConsumed = null,
  workspaceImages = [],
}) {
  const { currentAgent } = useAgent();

  return (
    <motion.div
      key="idle"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      className="flex-1 flex flex-col items-center justify-center px-6 overflow-hidden"
    >
      <div className="w-full max-w-2xl min-w-0">
        <HomeGreeting userName={userName} compact={compact} agentType={currentAgent} />
        <div className={compact ? "mt-4" : "mt-8"}>
          <ChatInput
            onSubmit={onSubmit}
            assets={assets}
            integrations={integrations}
            disabled={disabled}
            prefillText={prefillText}
            onPrefillConsumed={onPrefillConsumed}
            onUploadFile={onUploadFile}
            compact={compact}
            onAddImage={onAddImage}
            onSyncDraftImages={onSyncDraftImages}
            appendText={appendText}
            onAppendConsumed={onAppendConsumed}
            workspaceImages={workspaceImages}
          />
          <HomeFooter
            hasActiveConversation={false}
            conversations={conversations}
            showBrandKit={showBrandKit}
            brandKit={brandKit}
            assets={assets}
            onToggleLibrary={onToggleLibrary}
            onToggleBrandKit={onToggleBrandKit}
            onCloseBrandKit={onCloseBrandKit}
            onNewChat={() => {}}
            onSelectPrompt={onSelectPrompt}
            showSuggestivePrompts={showSuggestivePrompts}
            agentType={currentAgent}
          />
        </div>
      </div>
    </motion.div>
  );
}
