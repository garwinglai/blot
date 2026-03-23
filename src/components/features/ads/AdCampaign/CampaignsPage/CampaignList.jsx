"use client";

import CampaignCard from "./CampaignCard";

const STATUS_ORDER = { draft: 0, active: 1, paused: 2 };

export default function CampaignList({ campaigns, sortByStatus = false, accountStatus, onSelectCampaign }) {
  const sortedCampaigns = sortByStatus
    ? [...campaigns].sort((a, b) => {
        const orderA = STATUS_ORDER[a.status.toLowerCase()] ?? 3;
        const orderB = STATUS_ORDER[b.status.toLowerCase()] ?? 3;
        return orderA - orderB;
      })
    : campaigns;

  return (
    <div className="grid grid-cols-3 gap-4 items-stretch">
      {sortedCampaigns.map((campaign) => (
        <CampaignCard
          key={campaign.id}
          campaign={campaign}
          accountStatus={accountStatus}
          onSelect={onSelectCampaign}
        />
      ))}
    </div>
  );
}
