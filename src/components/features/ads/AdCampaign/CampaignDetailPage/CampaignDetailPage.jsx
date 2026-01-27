"use client";

import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { CenteredLayout } from "@/components/layout";
import CampaignInsights from "./CampaignInsights";
import CampaignChat from "./CampaignChat";
import { MOCK_CAMPAIGNS } from "../CampaignsPage/mockData";

export default function CampaignDetailPage({ campaignId }) {
  // TODO: Replace with useCampaign(campaignId) hook
  const campaign = MOCK_CAMPAIGNS.find((c) => c.id === campaignId);

  if (!campaign) {
    return (
      <CenteredLayout>
        <div className="py-8 text-center">
          <p className="text-slate">Campaign not found</p>
          <Link href="/ads/campaign" className="text-plum hover:underline mt-4 inline-block">
            Back to campaigns
          </Link>
        </div>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout className="max-w-6xl">
      <div className="py-8">
        <Header campaign={campaign} />
        <div className="flex gap-6">
          <div className="flex-1">
            <CampaignInsights campaign={campaign} />
          </div>
          <div className="w-[380px] shrink-0">
            <CampaignChat campaign={campaign} />
          </div>
        </div>
      </div>
    </CenteredLayout>
  );
}

function Header({ campaign }) {
  const statusColors = {
    active: "bg-emerald-100 text-emerald-700",
    paused: "bg-amber-100 text-amber-700",
    draft: "bg-slate/20 text-slate",
  };

  return (
    <header className="mb-8">
      <Link 
        href="/ads/campaign" 
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-4"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Back to campaigns
      </Link>
      <div className="flex items-center gap-3">
        <h1 className="text-3xl font-semibold text-ink">{campaign.name}</h1>
        <span className={`px-2.5 py-1 text-xs rounded-full ${statusColors[campaign.status.toLowerCase()]}`}>
          {campaign.status}
        </span>
      </div>
      <p className="text-slate mt-1">{campaign.objective}</p>
    </header>
  );
}
