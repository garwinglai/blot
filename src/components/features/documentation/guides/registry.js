// Single source of truth for the docs. Adding a guide = one component file plus
// one entry here — it drives both the panel's guide nav and the ?tab= routing. Order is
// the reading order: overview first, then setup, then the day-to-day work.
import OverviewGuide from "./OverviewGuide";
import GenerateCampaignGuide from "./GenerateCampaignGuide";
import BrandKitGuide from "./BrandKitGuide";
import MetaIntegrationGuide from "./MetaIntegrationGuide";
import AnalyzeCampaignsGuide from "./AnalyzeCampaignsGuide";
import GenerateAdsGuide from "./GenerateAdsGuide";

export const GUIDES = [
  { slug: "overview", label: "Overview", Component: OverviewGuide },
  { slug: "campaigns", label: "Generate a campaign", Component: GenerateCampaignGuide },
  { slug: "brand-kit", label: "Set up Brand Kit", Component: BrandKitGuide },
  { slug: "meta", label: "Connect Meta", Component: MetaIntegrationGuide },
  { slug: "analyze", label: "Analyze campaigns", Component: AnalyzeCampaignsGuide },
  { slug: "ads", label: "Generate ads", Component: GenerateAdsGuide },
];
