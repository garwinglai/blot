"use client";

import Link from "next/link";
import CampaignCardHeader from "./CampaignCardHeader";
import CampaignCardMetrics from "./CampaignCardMetrics";

export default function CampaignCard({ campaign, accountStatus, onSelect, healthStatus }) {
  const { id, name, status, effectiveStatus, hasIssues, issuesInfo, insights, endTime, createdTime } = campaign;

  const className = "flex flex-col h-full min-h-0 p-4 rounded-xl border border-slate/20 hover:border-plum/30 hover:bg-plum/5 transition-colors";

  const inner = (
    <>
      <CampaignCardHeader
        name={name}
        status={status}
        effectiveStatus={effectiveStatus}
        hasIssues={hasIssues}
        issuesInfo={issuesInfo}
        accountStatus={accountStatus}
        healthStatus={healthStatus}
      />
      <CampaignCardMetrics insights={insights} endTime={endTime} createdTime={createdTime} />
    </>
  );

  if (onSelect) {
    return (
      <button type="button" onClick={() => onSelect(id)} className={`${className} text-left`}>
        {inner}
      </button>
    );
  }

  return (
    <Link href={`/ads/campaign/${id}`} className={className}>
      {inner}
    </Link>
  );
}
