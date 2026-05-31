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
 * On first entry after onboarding, shows WelcomeMessage with capability cards.
 * Clicking a welcome prompt dismisses the welcome view and prefills ChatInput.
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
  onToggleLibrary,
  conversations,
  onSelectPrompt,
  onDismissWelcome,
  showSuggestivePrompts = true,
  compact = false,
  welcomeFlow = false,
  checklistLoading = false,
  onStartPlanning = null,
  isPlanning = false,
}) {
  // Welcome prompts launch a new conversation immediately instead of just
  // prefilling the input — saves the user the extra click to hit enter.
  const handleWelcomePrompt = (text) => {
    onDismissWelcome?.();
    if (text) {
      onSubmit?.(text);
    }
  };

  // Wait for checklist data before showing welcome flow so everything appears together
  const showWelcomeSkeleton = welcomeFlow && checklistLoading;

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
        {showWelcomeSkeleton ? (
          <WelcomeSkeleton />
        ) : welcomeFlow ? (
          <WelcomeMessage
            userName={userName}
            onSelectPrompt={handleWelcomePrompt}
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
                onStartPlanning={onStartPlanning}
                isPlanning={isPlanning}
              />
              <div className="mt-3">
                <HomeFooter
                  hasActiveConversation={false}
                  conversations={conversations}
                  onToggleLibrary={onToggleLibrary}
                  onNewChat={() => {}}
                  showSuggestivePrompts={showSuggestivePrompts}
                  onSelectPrompt={onSelectPrompt}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}
