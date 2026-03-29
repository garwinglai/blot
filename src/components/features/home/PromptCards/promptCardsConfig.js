import {
  RocketLaunchIcon,
  ChartBarIcon,
  PhotoIcon,
  PaintBrushIcon,
} from "@heroicons/react/24/outline";

const ALL_CARDS = [
  {
    id: "run-ads",
    title: "Run your first ad",
    description: "Create a campaign from scratch",
    icon: RocketLaunchIcon,
    prompt: "I want to create my first ad campaign",
    contexts: ["idle"],
  },
  {
    id: "analyze",
    title: "Analyze ad performance",
    description: "See how your campaigns are doing",
    icon: ChartBarIcon,
    prompt: "Analyze my Meta campaign performance",
    contexts: ["idle"],
    condition: (integrations) => integrations?.some((i) => i.platform === "meta"),
  },
  {
    id: "create-images",
    title: "Create ad images",
    description: "Generate visuals for your products",
    icon: PhotoIcon,
    prompt: "Create ad images for my products",
    contexts: ["idle"],
  },
  {
    id: "brand-kit",
    title: "Explore my brand kit",
    description: "Review colors, fonts, and voice",
    icon: PaintBrushIcon,
    prompt: "Show me my brand kit and suggest improvements",
    contexts: ["idle"],
  },
];

/**
 * Returns contextual prompt cards based on connected integrations.
 * @param {Array} integrations - from useIntegrations()
 * @param {string} context - "idle" (future: "empty-campaigns", "post-campaign")
 */
export function getContextualSuggestions(integrations = [], context = "idle") {
  return ALL_CARDS.filter((card) => {
    if (!card.contexts.includes(context)) return false;
    if (card.condition && !card.condition(integrations)) return false;
    return true;
  });
}
