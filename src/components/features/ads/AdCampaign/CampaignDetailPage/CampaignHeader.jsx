"use client";

import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
  deleted: { text: "text-red-500", dot: "bg-red-500" },
  archived: { text: "text-slate/50", dot: "bg-slate/50" },
};

export default function CampaignHeader({ campaign }) {
  const styles = STATUS_STYLES[campaign.status.toLowerCase()] || STATUS_STYLES.draft;
  const isDelivering = campaign.effectiveStatus === "ACTIVE" && !campaign.hasIssues;

  return (
    <header className="mb-4">
      <Link 
        href="/ads/campaign" 
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-6"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Back to campaigns
      </Link>
      
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className={`flex items-center gap-1.5 text-sm font-light ${styles.text}`}>
              <span className={`w-2 h-2 rounded-full ${styles.dot}`} />
              {campaign.status}
            </span>
            <span className="text-slate/30">|</span>
            {isDelivering ? (
              <span className="text-sm text-emerald-600">Delivering</span>
            ) : (
              <span className="text-sm text-slate">Not Delivering</span>
            )}
          </div>
          <h1 className="text-3xl font-semibold text-ink">{campaign.name}</h1>
          <p className="text-slate mt-1">{campaign.objective}</p>
        </div>
      </div>
    </header>
  );
}
