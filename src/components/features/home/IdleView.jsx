"use client";

import { motion } from "motion/react";
import { ChatInput } from "@/components/features/chat";
import HomeGreeting from "./HomeGreeting";
import HomeFooter from "./HomeFooter";
import { WelcomeMessage } from "./WelcomeMessage";
import WelcomeSkeleton from "./WelcomeMessage/WelcomeSkeleton";

/**
 * Centered chat block shown on the initial home page (no conversation).
 * Greeting + SuggestivePrompts + ChatInput + Footer.
 * On first entry after onboarding, shows WelcomeMessage with the Getting
 * Started checklist in place of the composer. Acting on any checklist item —
 * or "Go to chat" — dismisses the welcome view, which reveals the normal idle
 * view and sends the checklist up to the corner pill.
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
  onDismissWelcome,
  showSuggestivePrompts = true,
  compact = false,
  welcomeFlow = false,
  welcomeLoading = false,
  checklist,
  onMarkChecklistComplete,
}) {
  // `welcomeLoading` is already "welcome intended AND still loading" — it can't
  // be re-gated on welcomeFlow here, because welcomeFlow only turns true once
  // the data it's waiting for arrives.

  // px-2, not pl-2: the block only sits centered while it's narrower than the
  // column, so once a panel squeezes the chat below max-w-2xl the composer ran
  // flush against the right border while keeping its left inset.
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
          it fits and lets it scroll when it doesn't. Plain flex centering with
          overflow-hidden clipped the top of the welcome screen once the
          checklist made it taller than the viewport. */}
      <div className="min-h-full flex flex-col items-center justify-center py-6">
      <div className="w-full max-w-2xl min-w-0">
        {welcomeLoading ? (
          <WelcomeSkeleton />
        ) : welcomeFlow ? (
          <WelcomeMessage
            userName={userName}
            checklist={checklist}
            onMarkComplete={onMarkChecklistComplete}
            onLeaveWelcome={onDismissWelcome}
          />
        ) : (
          <>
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
              />
              <div className="mt-3">
                <HomeFooter
                  hasActiveConversation={false}
                  onNewChat={() => {}}
                  showSuggestivePrompts={showSuggestivePrompts}
                  onSelectPrompt={onSelectPrompt}
                />
              </div>
            </div>
          </>
        )}
      </div>
      </div>
    </motion.div>
  );
}
