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
        <div className="text-center">
          <p className="text-slate">Campaign not found</p>
          <Link href="/ads/campaign" className="text-plum hover:underline mt-4 inline-block">
            Back to campaigns
          </Link>
        </div>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout>
      <Header campaign={campaign} />
      <div className="flex gap-6">
        <div className="flex-1">
          <CampaignInsights campaign={campaign} />
        </div>
        <div className="w-px bg-slate/15 shrink-0" />
        <div className="w-[320px] shrink-0">
          <CampaignChat campaign={campaign} />
        </div>
      </div>
    </CenteredLayout>
  );
}

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
};

function Header({ campaign }) {
  const styles = STATUS_STYLES[campaign.status.toLowerCase()] || STATUS_STYLES.draft;

  return (
    <header className="mb-8">
      <Link 
        href="/ads/campaign" 
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-8"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Back to campaigns
      </Link>
      <span className={`flex items-center gap-1.5 text-sm font-light mb-2 ${styles.text}`}>
        <span className={`w-2 h-2 rounded-full ${styles.dot}`} />
        {campaign.status}
      </span>
      <h1 className="text-3xl font-semibold text-ink">{campaign.name}</h1>
      <p className="text-slate mt-1">{campaign.objective}</p>
    </header>
  );
}
