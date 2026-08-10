// Single source of truth for the guides. Adding one = a component file plus an
// entry here. This drives the left nav (grouped by category) and the ?tab=
// routing. Order inside a category is the order you would actually do the work.
import ResearchGuide from "./ResearchGuide";
import CampaignGuide from "./CampaignGuide";
import AnalyzeGuide from "./AnalyzeGuide";
import AdsGuide from "./AdsGuide";
import EditImagesGuide from "./EditImagesGuide";
import PromptingGuide from "./PromptingGuide";
import ImageGenerationGuide from "./ImageGenerationGuide";
import ProductKeyGuide from "./ProductKeyGuide";
import ImageKeyGuide from "./ImageKeyGuide";
import ModelsGuide from "./ModelsGuide";
import ChatLengthGuide from "./ChatLengthGuide";
import LearningGuide from "./LearningGuide";
import BrandKitGuide from "./BrandKitGuide";
import MetaGuide from "./MetaGuide";
import ShopifyGuide from "./ShopifyGuide";
import CanvaGuide from "./CanvaGuide";
import NotificationsGuide from "./NotificationsGuide";
import CreditsGuide from "./CreditsGuide";

export const CATEGORIES = [
  {
    id: "using",
    label: "Using Blot",
    guides: [
      { slug: "research", nav: "Competitor research", Component: ResearchGuide },
      { slug: "campaign", nav: "Create a campaign", Component: CampaignGuide },
      { slug: "analyze", nav: "Analyze a campaign", Component: AnalyzeGuide },
      { slug: "ads", nav: "Create ads", Component: AdsGuide },
      { slug: "edit", nav: "Edit images", Component: EditImagesGuide },
    ],
  },
  {
    id: "tips",
    label: "Tips",
    guides: [
      { slug: "prompting", nav: "Prompting", Component: PromptingGuide },
      { slug: "image-generation", nav: "Image generation", Component: ImageGenerationGuide },
      { slug: "product-key", nav: "The @ key", Component: ProductKeyGuide },
      { slug: "image-key", nav: "The # key", Component: ImageKeyGuide },
      { slug: "models", nav: "AI models", Component: ModelsGuide },
      { slug: "chat-length", nav: "Chat length", Component: ChatLengthGuide },
      { slug: "learning", nav: "How Blot learns", Component: LearningGuide },
    ],
  },
  {
    id: "integrations",
    label: "Integrations",
    guides: [
      { slug: "brand-kit", nav: "Brand Kit", Component: BrandKitGuide },
      { slug: "meta", nav: "Meta", Component: MetaGuide },
      { slug: "shopify", nav: "Shopify", Component: ShopifyGuide },
      { slug: "canva", nav: "Canva", Component: CanvaGuide },
    ],
  },
  {
    id: "billing",
    label: "Billing",
    guides: [
      { slug: "credits", nav: "How credits work", Component: CreditsGuide },
    ],
  },
  {
    id: "notifications",
    label: "Notifications",
    guides: [
      { slug: "notifications", nav: "What Blot tells you", Component: NotificationsGuide },
    ],
  },
];

/** Flat list in nav order. First entry is the default guide. */
export const GUIDES = CATEGORIES.flatMap((c) => c.guides);

// Slugs that shipped before this restructure. Old links and bookmarks still
// resolve instead of silently landing on the first guide.
const ALIASES = {
  overview: "campaign",
  campaigns: "campaign",
  integrations: "meta",
  "generate-ads": "ads",
  "edit-images": "edit",
  products: "campaign",
  assets: "image-key",
  launch: "campaign",
};

/** Resolve a ?tab= value to a guide, following old-slug aliases. Null if unknown. */
export function guideBySlug(slug) {
  if (!slug) return null;
  const target = ALIASES[slug] || slug;
  return GUIDES.find((g) => g.slug === target) || null;
}
