"use client";

import { useGettingStarted } from "./useGettingStarted";
import { useBrandKit } from "@/hooks/brand";

/**
 * Bundles FTUX state so PersistentChatPanel stays clean.
 *
 * Two separate signals:
 *   isFirstTimeUser  — controls WelcomeMessage vs HomeGreeting (only on genuine first visit)
 *   isChecklistVisible — controls checklist panel (persists for returning users with incomplete items)
 *
 * @param {{ isConversationsLoading: boolean, conversationCount: number }}
 */
export function useFirstTimeExperience({ isConversationsLoading, conversationCount }) {
  const { checklist, isChecklistVisible, isLoading: isGettingStartedLoading, dismissChecklist, refetch } = useGettingStarted();
  const { brandKit } = useBrandKit();

  // Loading state — show neutral skeleton (no greeting) to avoid flash
  const isFtuxLoading = isConversationsLoading || isGettingStartedLoading;

  // First-time user: checklist visible AND zero conversations AND data has loaded
  const isFirstTimeUser = !isFtuxLoading && isChecklistVisible && conversationCount === 0;

  return {
    isFirstTimeUser,
    isFtuxLoading,
    isChecklistVisible,
    checklist,
    brandKit,
    dismissChecklist,
    refetchChecklist: refetch,
  };
}
