"use client";

import { useMemo } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";

const MAX_NAME_LEN = 22;
const truncate = (s) => (s && s.length > MAX_NAME_LEN ? s.slice(0, MAX_NAME_LEN - 1) + "…" : s);

export default function ChatContextChip() {
  const { chatScope, openPanel, clearChatScope } = useWorkspace();
  const { campaigns } = useCampaigns();

  const chip = useMemo(() => {
    if (chatScope?.panel === "campaigns" && chatScope.campaignId) {
      const match = campaigns.find(
        (c) => c.id === chatScope.campaignId || c.meta_campaign_id === chatScope.campaignId
      );
      const name = match?.name || "Campaign";
      return {
        label: `Chatting with: ${truncate(name)}`,
        panel: "campaigns",
        data: { campaignId: chatScope.campaignId },
      };
    }
    if (chatScope?.panel === "products") {
      return { label: "Chatting with: Products", panel: "products", data: {} };
    }
    return null;
  }, [chatScope, campaigns]);

  if (!chip) return null;

  return (
    <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-paper/70 backdrop-blur-md border border-slate/20 shadow-sm text-[11px] text-ink/75 hover:bg-paper/85 transition-colors">
      <button
        type="button"
        onClick={() => openPanel(chip.panel, chip.data)}
        className="truncate max-w-[200px] text-left outline-none"
        title={chip.label}
      >
        {chip.label}
      </button>
      <button
        type="button"
        onClick={clearChatScope}
        className="p-0.5 rounded-full text-ink/40 hover:text-ink/80 transition-colors"
        aria-label="Clear chat context"
      >
        <XMarkIcon className="w-3 h-3" />
      </button>
    </div>
  );
}
