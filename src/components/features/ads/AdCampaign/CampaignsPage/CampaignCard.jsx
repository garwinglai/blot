"use client";

import Link from "next/link";
import CampaignCardHeader from "./CampaignCardHeader";
import CampaignCardMetrics from "./CampaignCardMetrics";

export default function CampaignCard({ campaign, accountStatus }) {
  const { id, name, status, effectiveStatus, hasIssues, issuesInfo, insights } = campaign;

  return (
    <Link
      href={`/ads/campaign/${id}`}
      className="flex flex-col h-full min-h-0 p-4 rounded-xl border border-slate/20 hover:border-plum/30 hover:bg-plum/5 transition-colors"
    >
      <CampaignCardHeader
        name={name}
        status={status}
        effectiveStatus={effectiveStatus}
        hasIssues={hasIssues}
        issuesInfo={issuesInfo}
        accountStatus={accountStatus}
      />
      <CampaignCardMetrics insights={insights} />
    </Link>
  );
}
