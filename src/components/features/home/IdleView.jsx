"use client";

import { motion } from "motion/react";
import { ChatInput } from "@/components/features/chat";
import HomeGreeting from "./HomeGreeting";
import HomeFooter from "./HomeFooter";

export default function IdleView({
  userName,
  prefillText,
  onPrefillConsumed,
  assets,
  integrations,
  disabled,
  onSubmit,
  onNewChat,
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
}) {
  return (
    <motion.div
      key="idle"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.08 }}
      className="flex-1 flex flex-col items-center justify-center px-6 overflow-hidden"
    >
      <div className="w-full max-w-2xl min-w-0">
        <HomeGreeting userName={userName} compact={compact} />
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
            onNewChat={onNewChat}
            onSelectPrompt={onSelectPrompt}
            showSuggestivePrompts={showSuggestivePrompts}
          />
        </div>
      </div>
    </motion.div>
  );
}
