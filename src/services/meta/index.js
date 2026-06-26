/**
 * Meta Marketing API Services
 * Comprehensive business logic for Meta ads management and analytics
 *
 * Provides all data needed for an agentic AI to:
 * - Analyze campaign/ad set/ad performance
 * - Understand targeting and delivery settings
 * - Get insights with demographic/placement breakdowns
 * - Identify optimization opportunities
 * - Troubleshoot delivery issues
 */

// Campaign level operations
export {
  getCampaigns,
  getDeletedCampaigns,
  getCampaign,
  getCampaignInsights,
  getAdAccountSpendingStatus,
  createCampaign,
  copyCampaign,
  asyncCopyCampaign,
  updateCampaign,
  archiveCampaign,
  bulkUpdateCampaigns,
} from "./campaigns";

// Campaign context for AI (chat) — fetches campaign + builds prompt summary
export { fetchCampaignContext } from "./campaignContext";

// Ad Set level operations (targeting, optimization, delivery)
export {
  getAdSets,
  getAdSetsByAccount,
  getAdSet,
  getAdSetInsights,
  getDeliveryEstimate,
  createAdSet,
  copyAdSet,
  updateAdSet,
  archiveAdSet,
  bulkUpdateAdSets,
  bulkUpdateAdSetsByCampaign,
} from "./adsets";

// Ad level operations (creatives, copy, CTAs)
export {
  getAds,
  getAdsByCampaign,
  getAdsByAccount,
  getAd,
  getAdInsights,
  getCreative,
  getAdPreviews,
  createAd,
  copyAd,
  updateAd,
  archiveAd,
  bulkUpdateAds,
  bulkUpdateAdsByAdSet,
  bulkUpdateAdsByCampaign,
  createCreative,
} from "./ads";

// Custom Audiences (Phase 4 + 5)
export {
  createCustomAudience,
  addUsersToAudience,
  getAudienceDetails,
  createAudienceFromList,
  createWebsiteCustomAudience,
  getOrCreateWebsiteAudience,
} from "./customAudiences";

// Shared utilities
export { normalizeAdAccountId } from "./utils";
export { getMinimumBudgets, OBJECTIVE_TO_MIN_FIELD } from "./minimumBudgets";

// Advanced insights with breakdowns
export {
  // Main insights function
  getInsightsWithBreakdowns,

  // Breakdown shortcuts
  getInsightsByDemographics,
  getInsightsByCountry,
  getInsightsByPlacement,
  getInsightsByDevice,

  // Time-based insights
  getDailyInsights,
  getWeeklyInsights,
  getMonthlyInsights,

  // Level-based insights
  getCampaignInsightsByAd,
  getCampaignInsightsByAdSet,
  getAccountInsights,

  // Helpers
  extractActionValue,
  extractCostPerAction,

  // Constants
  BREAKDOWN_TYPES,
  DATE_PRESETS,
  ACTION_TYPES,
} from "./insights";
