"use client";

import { PauseCircleIcon } from "@heroicons/react/24/solid";
import StatusDot from "../../CampaignsPage/StatusDot";

function statusKey(campaign) {
  if (campaign.status === "Active") return campaign.isSpending ? "live" : "idle";
  if (campaign.status === "Paused") return "paused";
  return (campaign.status || "").toLowerCase() || "draft";
}

export default function CampaignHeader({ campaign }) {
  const key = statusKey(campaign);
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
