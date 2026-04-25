"use client";

import { useMemo } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";

const MAX_NAME_LEN = 22;
const truncate = (s) => (s && s.length > MAX_NAME_LEN ? s.slice(0, MAX_NAME_LEN - 1) + "…" : s);

export default function ChatContextChip() {
  const { chatScope, activePanel } = useWorkspace();
  const { campaigns } = useCampaigns();

  const label = useMemo(() => {
    if (chatScope?.panel === "campaigns" && chatScope.campaignId) {
      const match = campaigns.find(
        (c) => c.id === chatScope.campaignId || c.meta_campaign_id === chatScope.campaignId
      );
      return `Chatting with: ${truncate(match?.name || "Campaign")} …`;
    }
    if (chatScope?.panel === "products") {
      return "Chatting with: Products …";
    }
    return null;
  }, [chatScope, campaigns]);

  if (!label || !activePanel) return null;

  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-paper/70 backdrop-blur-md border border-slate/20 shadow-sm text-[11px] text-ink/75">
      <ChatBubbleLeftIcon className="w-3 h-3 text-ink/60" />
      <span className="truncate max-w-[200px]">{label}</span>
    </div>
  );
}
