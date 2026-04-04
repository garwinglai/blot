/**
 * Hooks — organized by domain.
 * Import from "@/hooks" — e.g. import { useUser, useChat } from "@/hooks"
 */

// Auth
export { useUser, useGoogleAuth, useEmailAuth } from "./auth";

// Chat
export { useChat, useConversations } from "./chat";

// Brand
export { useBrandKit, useAssets } from "./brand";

// Meta Marketing API
export {
  useMetaAccounts,
  useMetaCampaigns,
  useMetaCampaign,
  useMetaAdSets,
  useMetaAdSet,
  useMetaAds,
  useMetaAd,
  useMetaInsights,
  useMetaDemographics,
  useMetaCountryBreakdown,
  useMetaPlacementBreakdown,
  useMetaDeviceBreakdown,
  useMetaDailyInsights,
  useMetaAccountSummary,
} from "./meta";

// Ads (generated ads, layers, editor)
export { useAds, useAd, useAdLayers, useAdEditor, useAdHistory } from "./ads";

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
export { useClickOutside, useDropdown, useTypewriter, useExpandable } from "./ui";

// Billing
export { useSubscription, useUsage } from "./billing";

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
export { useCampaignHealth, useCampaignsHealth } from "./campaign";

// Utils
export { useAutoSave } from "./utils";
