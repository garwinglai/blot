import { CampaignDetailPage } from "@/components/features/ads/AdCampaign";

export default function CampaignDetailRoute({ params }) {
  return <CampaignDetailPage campaignId={params.id} />;
}
