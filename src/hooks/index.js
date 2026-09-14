/**
 * Hooks — organized by domain.
 * Import from "@/hooks" — e.g. import { useUser, useChat } from "@/hooks"
 */

// Auth
export { useUser, useGoogleAuth, useEmailAuth, useAuthGate } from "./auth";

// Chat
export { useChat, useConversations, useDesktopNotification } from "./chat";

// Brand
export { useBrandKit, useAssets } from "./brand";

// Meta Marketing API
export {
  useMetaAccounts,
  useMetaCampaigns,
  useMetaCampaign,
  useMetaAdSets,
  preloadMetaAdSets,
  useMetaAds,
  preloadMetaAds,
  useMetaInsights,
  useMetaDemographics,
  useMetaCountryBreakdown,
  useMetaRegionBreakdown,
} from "./meta";

// Integrations
export { useIntegrations } from "./integrations";

// Actions (Blot campaign/approval actions)
export { useExecuteBlotAction } from "./actions";

// UI utilities
export { useClickOutside } from "./ui";

// Feedback
export { useFeedback } from "./feedback";
export { useReviewPrompt } from "./reviews";

// Getting Started

// Products
export { useProducts } from "./products";

// Notifications
export { useNotifications } from "./notifications";

// Campaign health
export { useCampaignHealth, useCampaignBenchmarks } from "./campaign";

// Settings
export { useEmailPreferences } from "./settings";

