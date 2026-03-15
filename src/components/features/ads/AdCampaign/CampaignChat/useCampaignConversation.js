"use client";

import { useCallback, useEffect, useRef } from "react";
import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Get or create the campaign-scoped conversation for the chat panel.
 * When initialConversationId is provided (from "See Campaign" nav), use that
 * conversation directly and PATCH campaign_id into its metadata.
 * @param {string} campaignId - Meta campaign ID
 * @param {string} [initialConversationId] - Existing conversation to reuse
 */
export function useCampaignConversation(campaignId, initialConversationId) {
  const skipSWR = !!initialConversationId;
  const url = !skipSWR && campaignId ? `/api/conversations?campaignId=${encodeURIComponent(campaignId)}` : null;
  const { data, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  const conversations = data?.conversations ?? [];
  const conversationId = initialConversationId || conversations[0]?.id || null;

  // When reusing a conversation from another context, patch campaign_id into metadata
  const patchedRef = useRef(false);
  useEffect(() => {
    if (initialConversationId && campaignId && !patchedRef.current) {
      patchedRef.current = true;
      fetch(`/api/conversations/${initialConversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ metadata: { campaign_id: campaignId } }),
      }).catch(() => {});
    }
  }, [initialConversationId, campaignId]);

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

  return { conversationId, createConversation, isLoading: skipSWR ? false : isLoading, mutate };
}
