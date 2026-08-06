"use client";

import { useCallback } from "react";
import useSWR from "swr";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Every chat about a campaign, plus a way to jump into one.
 *
 * A campaign can carry several: the thread its plan was built in, and one per
 * notification the user opened. See /api/campaigns/[id]/chats — the two live in
 * different places and only the server can union them.
 *
 * @param {string|null} campaignId — Blot campaign UUID or Meta campaign id
 * @returns {{ chats: Array, openChat: (id: string) => void, activeConversationId: string|null }}
 */
export function useCampaignChat(campaignId) {
  const { openConversation, activeConversationId } = useWorkspace();
  const { data } = useSWR(
    campaignId ? `/api/campaigns/${campaignId}/chats` : null,
    fetcher,
  );

  const openChat = useCallback((id) => {
    if (id) openConversation(id);
  }, [openConversation]);

  return {
    chats: data?.chats || [],
    openChat,
    activeConversationId,
  };
}
