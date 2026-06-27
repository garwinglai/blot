"use client";

import { useMemo } from "react";
import { ChatBubbleLeftIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";

export default function ChatContextChip() {
  const { chatScope, activePanel } = useWorkspace();
  const { campaigns } = useCampaigns();

  const label = useMemo(() => {
    if (chatScope?.panel === "campaigns" && chatScope.campaignId) {
      const match = campaigns.find(
        (c) => c.id === chatScope.campaignId || c.meta_campaign_id === chatScope.campaignId
      );
      return `Chatting with: ${match?.name || "Campaign"}`;
    }
    if (chatScope?.panel === "products") {
      return "Chatting with: Products";
    }
    return null;
  }, [chatScope, campaigns]);

  if (!label || !activePanel) return null;

  return (
    <div className="inline-flex w-max items-center gap-1.5 px-2.5 py-1 rounded-full bg-paper/70 backdrop-blur-md text-[11px] text-ink/75">
      <ChatBubbleLeftIcon className="w-3 h-3 shrink-0 text-ink/60" />
      <span className="whitespace-nowrap">{label}</span>
    </div>
  );
}
