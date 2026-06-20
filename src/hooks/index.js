/**
 * Hooks — organized by domain.
 * Import from "@/hooks" — e.g. import { useUser, useChat } from "@/hooks"
 */

// Auth
export { useUser, useGoogleAuth, useEmailAuth } from "./auth";

// Chat
export { useChat, useConversations, useDesktopNotification } from "./chat";

// Brand
export { useBrandKit, useAssets, useShopifyConnectPrompt } from "./brand";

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

// Ads (generated ads, layers, editor)
export { useAds, useAd, useAdLayers, useAdEditor } from "./ads";

// Leads
export {
  useLeads,
  createLeadSearch,
  deleteLead,
  deleteLeadSearch,
  renameLeadSearch,
  exportLeads,
} from "./leads";

// Integrations
export { useIntegrations } from "./integrations";

// Actions (Blot campaign/approval actions)
export { useExecuteBlotAction } from "./actions";

// UI utilities
export { useClickOutside, useTypewriter } from "./ui";

// Feedback
export { useFeedback } from "./feedback";

// Onboarding
export {
  useOnboarding,
  useBackgroundImport,
  useBackgroundShopifyHydration,
  useShopifyData,
  usePlatformDetection,
} from "./onboarding";

// Getting Started
export { useGettingStarted } from "./getting-started";

// Products
export { useProducts } from "./products";

// Notifications
export { useNotifications } from "./notifications";

// Campaign health
export { useCampaignHealth, useCampaignsHealth, useCampaignBenchmarks, useMarkViewed } from "./campaign";

// Settings
export { useEmailPreferences } from "./settings";

// Utils
export { useAutoSave } from "./utils";
