"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";

// A paused campaign that has never gone live (no `wentLiveAt`) reads as "In Meta
// drafts"; one that ran and stopped reads as "Paused". The `campaign` object is
// Meta-derived (status "Paused"/"Active") for live campaigns and the DB row
// (lowercase status) in the Plan-panel brief, so handle both casings.
function statusKey(campaign, wentLiveAt) {
  if (campaign.status === "Active") return campaign.isSpending ? "live" : "idle";
  if (campaign.status === "Paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  const s = (campaign.status || "").toLowerCase();
  if (s === "paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  return s || "draft";
}

export default function CampaignHeader({ campaign, wentLiveAt }) {
  const key = statusKey(campaign, wentLiveAt);
  const showNotSpending =
    campaign.status === "Active" && !campaign.spendStatusUnknown && !campaign.isSpending;

  return (
    <header className="mb-6 min-w-0">
      <h1 className="text-lg font-medium text-ink truncate">{campaign.name}</h1>
      <div className="mt-1 flex items-center flex-wrap gap-x-2.5 gap-y-1 text-xs text-slate">
        <StatusDot status={key} />
        {showNotSpending && (
          <>
            <span className="text-slate/30" aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5 text-slate">
              <PauseCircleIcon className="w-3.5 h-3.5 text-slate/60" />
              Not spending
            </span>
          </>
        )}
      </div>
    </header>
  );
}
