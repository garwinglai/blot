"use client";

import { CenteredLayout } from "@/components/layout";
import CampaignDetailContent from "./CampaignDetailContent";
import CampaignChat from "../CampaignChat";

const WIDE_LAYOUT = "max-w-6xl";

export default function CampaignDetailPage({ campaignId, initialConversationId }) {
  return (
    <CenteredLayout maxWidth={WIDE_LAYOUT} className="pt-8 !pb-0 h-[calc(100vh-4rem)] overflow-hidden">
      <div className="flex gap-6 h-full">
        <div className="flex-1 min-w-0">
          <CampaignDetailContent campaignId={campaignId} />
        </div>
        <div className="w-px bg-slate/15 shrink-0" />
        <div className="w-[400px] shrink-0">
          <CampaignChat campaign={{ id: campaignId }} initialConversationId={initialConversationId} />
        </div>
      </div>
    </CenteredLayout>
  );
}
