import { use } from "react";
import { CampaignDetailPage } from "@/components/features/ads/AdCampaign";

export default function CampaignDetailRoute({ params, searchParams }) {
  const { id } = use(params);
  const { conversationId } = use(searchParams);
  return <CampaignDetailPage campaignId={id} initialConversationId={conversationId} />;
}
