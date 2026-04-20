"use client";

import { useMemo } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCampaigns } from "@/hooks/campaign/useCampaigns";

const MAX_NAME_LEN = 22;
const truncate = (s) => (s && s.length > MAX_NAME_LEN ? s.slice(0, MAX_NAME_LEN - 1) + "…" : s);

export default function ChatContextChip() {
  const { activePanel, panelData, openPanel, closePanel } = useWorkspace();
  const { campaigns } = useCampaigns();

  const chip = useMemo(() => {
    if (activePanel === "campaigns" && panelData?.campaignId) {
      const match = campaigns.find(
        (c) => c.id === panelData.campaignId || c.meta_campaign_id === panelData.campaignId
      );
      const name = match?.name || "Campaign";
      return { label: `Chatting with: ${truncate(name)}`, panel: "campaigns", data: panelData };
    }
    if (activePanel === "products") {
      return { label: "Chatting with: Products", panel: "products", data: {} };
    }
    return null;
  }, [activePanel, panelData, campaigns]);

  if (!chip) return null;

  return (
    <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-plum/5 border border-plum/15 text-[11px] text-ink/75 hover:bg-plum/10 transition-colors">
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
        onClick={closePanel}
        className="p-0.5 rounded-full text-ink/40 hover:text-ink/80 transition-colors"
        aria-label="Clear chat context"
      >
        <XMarkIcon className="w-3 h-3" />
      </button>
    </div>
  );
}
