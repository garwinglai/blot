import { use } from "react";
import { CampaignDetailPage } from "@/components/features/ads/AdCampaign";

export default function CampaignDetailRoute({ params }) {
  const { id } = use(params);
  return <CampaignDetailPage campaignId={id} />;
}
