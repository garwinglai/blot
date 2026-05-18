"use client";

import { DocumentTextIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function CampaignLinkCard({ campaignId, campaignName, loading = false }) {
  const { openPanel } = useWorkspace();

  // Loading variant — renders before the plan row lands so the message has an
  // anchor at the top during streaming instead of a dead-cursor gap at the end.
  if (loading) {
    return (
      <div
        aria-busy="true"
        className="mt-3 flex items-center gap-3 px-4 py-3.5 rounded-xl border border-plum/20 bg-plum/5 w-full text-left shadow-sm animate-pulse"
      >
        <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-plum/15 shrink-0">
          <DocumentTextIcon className="w-5 h-5 text-plum/70" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-ink/80">Putting your plan together</p>
          <p className="text-[11px] text-slate/60 truncate">A moment while I write it out…</p>
        </div>
      </div>
    );
  }

  if (!campaignId) return null;

  function handleClick() {
    openPanel("campaigns", { campaignId, tab: "plan" });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-3 flex items-center gap-3 px-4 py-3.5 rounded-xl border border-plum/25 bg-plum/5 hover:border-plum/45 hover:bg-plum/8 transition-colors w-full text-left shadow-sm"
    >
      <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-plum/15 shrink-0">
        <DocumentTextIcon className="w-5 h-5 text-plum" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-ink">View Campaign Plan</p>
        <p className="text-[11px] text-slate/60 truncate">{campaignName || "Campaign"}</p>
      </div>
      <ChevronRightIcon className="w-4 h-4 text-plum/60 shrink-0" />
    </button>
  );
}
