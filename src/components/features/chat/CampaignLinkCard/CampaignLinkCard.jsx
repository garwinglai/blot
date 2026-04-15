"use client";

import { BuildingStorefrontIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const STATUS_STYLES = {
  planning: "bg-slate/10 text-slate",
  draft: "bg-slate/10 text-slate",
  approved: "bg-plum/10 text-plum",
  ready: "bg-plum/10 text-plum",
  live: "bg-emerald-500/10 text-emerald-600",
  paused: "bg-amber-500/10 text-amber-600",
  completed: "bg-slate/10 text-slate",
  imported: "bg-sky-500/10 text-sky-600",
};

export default function CampaignLinkCard({ campaignId, campaignName, status }) {
  const { openPanel } = useWorkspace();

  if (!campaignId) return null;

  const statusStyle = STATUS_STYLES[status] || STATUS_STYLES.planning;
  const displayStatus = status ? status.charAt(0).toUpperCase() + status.slice(1) : "Planning";

  return (
    <button
      type="button"
      onClick={() => openPanel("campaigns", { campaignId })}
      className="mt-3 flex items-center gap-3 px-4 py-3 rounded-xl border border-slate/15 hover:border-slate/25 hover:bg-slate/3 transition-colors w-full text-left"
    >
      <BuildingStorefrontIcon className="w-5 h-5 text-slate/50 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-ink truncate">{campaignName || "Campaign"}</p>
      </div>
      <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-medium ${statusStyle}`}>
        {displayStatus}
      </span>
      <ChevronRightIcon className="w-4 h-4 text-slate/30 shrink-0" />
    </button>
  );
}
