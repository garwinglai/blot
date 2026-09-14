"use client";

import { motion } from "motion/react";
import { ChatInput } from "@/components/features/chat";
import HomeGreeting from "./HomeGreeting";
import HomeFooter from "./HomeFooter";

/**
 * Centered chat block shown on the initial home page (no conversation).
 * Greeting + SuggestivePrompts + ChatInput + Footer.
 *
 * ⚠️ The welcome tutorial must still lock this composer. The tutorial renders
 * through ActiveView, but this view shows on first load and when creating its
 * conversation fails. `disabled` and `lockLabel` come down from the panel so
 * this composer is not a way around the gate.
 */
export default function IdleView({
  userName,
  prefillText,
  onPrefillConsumed,
  assets,
  products,
  isLoading = false,
  onAbort,
  onSubmit,
  onUploadFile,
  onSelectPrompt,
  showSuggestivePrompts = true,
  compact = false,
  disabled = false,
  lockLabel = null,
}) {
  // px-2, not pl-2: once a panel squeezes the chat below max-w-2xl the block is
  // no longer centered and needs a right inset too.
  return (
    <motion.div
      key="idle"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
      className="@container/idle flex-1 overflow-y-auto px-2"
    >
      {/* min-h-full + justify-center keeps the block vertically centered when
          it fits and lets it scroll when it doesn't, without clipping the top. */}
      <div className="min-h-full flex flex-col items-center justify-center py-6">
        <div className="w-full max-w-2xl min-w-0">
          <HomeGreeting userName={userName} compact={compact} />
          <div className={compact ? "mt-4" : ""}>
            <ChatInput
              onSubmit={onSubmit}
              onAbort={onAbort}
              assets={assets}
              products={products}
              isLoading={isLoading}
              prefillText={prefillText}
              onPrefillConsumed={onPrefillConsumed}
              onUploadFile={onUploadFile}
              compact={compact}
              disabled={disabled}
              lockLabel={lockLabel}
            />
            <div className="mt-3">
              <HomeFooter
                hasActiveConversation={false}
                onNewChat={() => {}}
                showSuggestivePrompts={showSuggestivePrompts && !disabled}
                onSelectPrompt={onSelectPrompt}
              />
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
