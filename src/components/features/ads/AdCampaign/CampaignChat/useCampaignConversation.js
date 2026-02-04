"use client";

import { useCallback } from "react";
import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Get or create the campaign-scoped conversation for the chat panel.
 * New users (first time on campaign page) have no conversation until first send.
 * @param {string} campaignId - Meta campaign ID
 * @returns {{ conversationId: string|null, createConversation: () => Promise<{ id: string }|null>, isLoading: boolean, mutate: () => void }}
 */
export function useCampaignConversation(campaignId) {
  const url = campaignId ? `/api/conversations?campaignId=${encodeURIComponent(campaignId)}` : null;
  const { data, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  const conversations = data?.conversations ?? [];
  const conversationId = conversations[0]?.id ?? null;

  const createConversation = useCallback(async () => {
    if (!campaignId) return null;
    try {
      const response = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId }),
      });
      if (!response.ok) throw new Error("Failed to create conversation");
      const { conversation } = await response.json();
      await mutate();
      return conversation;
    } catch (err) {
      console.error("useCampaignConversation createConversation:", err);
      return null;
    }
  }, [campaignId, mutate]);

  return { conversationId, createConversation, isLoading, mutate };
}
