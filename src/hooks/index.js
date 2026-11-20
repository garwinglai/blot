/**
 * Hooks — organized by domain.
 * Import from "@/hooks" — e.g. import { useUser, useChat } from "@/hooks"
 */

// Auth
export { useUser, useGoogleAuth, useEmailAuth, useAuthGate } from "./auth";

// Chat
export { useChat, useConversations, useDesktopNotification } from "./chat";

// Brand
export { useBrandKit, useAssets, useBusinessFacts, useFactExamples } from "./brand";

// Meta Marketing API
export {
  useMetaAccounts,
  readMetaAccounts,
  useMetaCampaigns,
  useMetaCampaign,
  useMetaAdSets,
  useMetaAds,
  preloadMetaAds,
  useCampaignMetaNumbers,
  useMetaInsights,
  useMetaDemographics,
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

// Products
export { useProducts } from "./products";

// Notifications
export { useNotifications } from "./notifications";

// Campaign health
export { useCampaignHealth, useCampaignBenchmarks } from "./campaign";

