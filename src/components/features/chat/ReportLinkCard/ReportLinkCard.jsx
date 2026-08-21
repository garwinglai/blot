"use client";

import { ChartBarIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

/**
 * Rendered for older messages that carry a `campaign_report` payload, from back when
 * chat ran the analysis itself. Nothing produces one now (the picker opens the panel
 * and the owner presses Analyze there), so this is a HISTORY renderer — deleting it
 * would blank those cards in past conversations. Opens the campaign's
 * Report tab (the 2-column analysis + recommended actions view).
 */
export default function ReportLinkCard({ campaignEntityId, headline }) {
  const { openPanel } = useWorkspace();

  if (!campaignEntityId) return null;

  function handleClick() {
    openPanel("campaigns", { campaignId: campaignEntityId, tab: "report" });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="mt-3 flex items-center gap-3 px-4 py-3.5 rounded-xl border border-plum/25 bg-plum/5 hover:border-plum/45 hover:bg-plum/8 transition-colors w-full text-left shadow-sm"
    >
      <span className="flex items-center justify-center w-9 h-9 rounded-lg bg-plum/15 shrink-0">
        <ChartBarIcon className="w-5 h-5 text-plum" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-ink">View report</p>
        <p className="text-[11px] text-slate/60 truncate">{headline || "Campaign analysis"}</p>
      </div>
      <ChevronRightIcon className="w-4 h-4 text-plum/60 shrink-0" />
    </button>
  );
}
