import ToolPageBody from "@/components/features/tools/ToolPageBody";
import CampaignForm from "@/components/features/tools/CampaignForm";

export const metadata = {
  title: "Free Meta campaign analyzer | Blot",
  description:
    "Drop your Ads Manager export and Blot finds where the funnel leaks, whether the budget can clear the learning phase, and what to change first.",
};

export default function CampaignToolPage() {
  return (
    <ToolPageBody
      toolKey="campaign"
      promise="Blot reads your numbers the way a media buyer would, and tells you what to change first."
    >
      <CampaignForm />
    </ToolPageBody>
  );
}
