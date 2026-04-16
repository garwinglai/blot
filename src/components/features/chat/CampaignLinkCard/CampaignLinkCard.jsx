"use client";

import { DocumentTextIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function CampaignLinkCard({ campaignId, planId, campaignName, status }) {
  const { openPanel } = useWorkspace();

  if (!campaignId && !planId) return null;

  function handleClick() {
    if (planId) {
      openPanel("plan", { planId });
    } else {
      openPanel("campaigns", { campaignId });
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-3 flex items-center gap-3 px-4 py-3 rounded-xl border border-slate/15 hover:border-plum/30 hover:bg-plum/3 transition-colors w-full text-left"
    >
      <DocumentTextIcon className="w-5 h-5 text-plum/50 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-ink">View Campaign Plan</p>
        <p className="text-[11px] text-slate/50 truncate">{campaignName || "Campaign"}</p>
      </div>
      <ChevronRightIcon className="w-4 h-4 text-slate/30 shrink-0" />
    </button>
  );
}
