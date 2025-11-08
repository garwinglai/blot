"use client";

import { usePathname } from "next/navigation";
import { useCampaigns } from "@/hooks/useCampaigns";
import CampaignsListLoading from "./CampaignsListLoading";
import CampaignsListEmpty from "./CampaignsListEmpty";
import CampaignListItem from "./CampaignListItem";

export default function CampaignsList() {
  const pathname = usePathname();
  const { campaigns, loading } = useCampaigns();

  if (loading) {
    return <CampaignsListLoading />;
  }

  if (campaigns.length === 0) {
    return <CampaignsListEmpty />;
  }

  return (
    <div className="space-y-0">
      {campaigns.map((campaign) => {
        const isActive = pathname === `/campaigns/${campaign.id}`;
        return (
          <CampaignListItem
            key={campaign.id}
            campaign={campaign}
            isActive={isActive}
          />
        );
      })}
    </div>
  );
}
