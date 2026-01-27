"use client";

import CampaignCard from "./CampaignCard";

export default function CampaignList({ campaigns }) {
  return (
    <div className="space-y-3">
      {campaigns.map((campaign) => (
        <CampaignCard key={campaign.id} campaign={campaign} />
      ))}
    </div>
  );
}
