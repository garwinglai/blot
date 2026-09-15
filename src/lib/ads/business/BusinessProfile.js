/**
 * BusinessProfile.
 * Builds a structured profile from brand kit + integrations for strategy/guardrails.
 * Never assume AOV/margin; those are optional when user provides them.
 *
 * @typedef {Object} BusinessProfile
 * @property {number} [budgetAmount] - Budget in cents (when known from conversation)
 * @property {"daily"|"lifetime"} [budgetPeriod]
 * @property {import("./tiers").BudgetTier} [budgetTier] - From getBudgetTier when budget known
 * @property {boolean} isColdStart - No Meta pixel or no conversion history
 * @property {string[]} primaryProductIds - Asset IDs for product images (empty if unknown)
 * @property {boolean} hasProductImages
 * @property {number} [AOV] - Optional; never assume
 * @property {number} [grossMarginPercent] - Optional; never assume
 * @property {string} nicheCategory - industry || "general"
 * @property {boolean} hasPixel - Meta pixel connected
 * @property {number} [breakEvenROAS] - Computed when AOV + margin known
 * @property {number} [breakEvenCPA] - Computed when AOV + margin known
 */

import { calculateBreakEvenCPA, calculateBreakEvenROAS } from "./mathHelpers";
import { getBudgetTier } from "./tiers";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { accountRowFor } from "@/lib/ads/meta/defaultAdAccount";

/** Sensitive niches that may require confirmation. */
export const SENSITIVE_NICHES = ["politics", "health", "finance", "legal"];

/**
 * Build BusinessProfile from Supabase + optional brand kit.
 * @param {Object} supabase - Authenticated Supabase client
 * @param {string} userId - User ID
 * @param {Object} [opts] - Options
 * @param {import("@/lib/brand/schema").BrandKit|null} [opts.brandKit] - Pre-built brand kit
 * @param {Object} [opts.conversationMetadata] - conversation.metadata (for cached budget, etc.)
 * @returns {Promise<BusinessProfile>}
 */
export async function buildBusinessProfile(supabase, userId, opts = {}) {
  const { brandKit = null, conversationMetadata = {} } = opts;

  let hasProductImages = false;
  let nicheCategory = "general";
  let primaryProductIds = [];

  if (brandKit) {
    hasProductImages = brandKit.has_product_images ?? false;
    nicheCategory = (brandKit.industry || "general").toLowerCase();
    primaryProductIds = (brandKit.assets || [])
      .filter((a) => a.asset_category === "product")
      .map((a) => a.id);
  }

  // Meta integration — read actual pixel status from stored metadata. This chat's
  // account, then the default. `.maybeSingle()` errored on a second account, so
  // every owner with two accounts read as having no pixel.
  const { data: metaRows } = await rowsForUser(supabase, userId, "access_token, ad_account_id, metadata");
  const integration = accountRowFor(metaRows, conversationMetadata?.selected_ad_account_id);

  const pixelStatus = integration?.metadata?.pixel_status || "missing";
  const hasPixel = pixelStatus === "active";
  const isColdStart = pixelStatus !== "active";

  // Optional: budget from conversation metadata (set when user confirms or proposes)
  const budgetCents = conversationMetadata?.business_profile?.budgetAmount;
  const budgetTier = budgetCents != null ? getBudgetTier(budgetCents) : undefined;

  // Optional: AOV/margin from metadata (never assume; user must provide)
  const aov = conversationMetadata?.business_profile?.AOV;
  const margin = conversationMetadata?.business_profile?.grossMarginPercent;
  let breakEvenROAS;
  let breakEvenCPA;
  if (aov != null && margin != null && margin > 0) {
    breakEvenROAS = calculateBreakEvenROAS(margin);
    breakEvenCPA = calculateBreakEvenCPA(aov, margin);
  }

  return {
    budgetAmount: budgetCents,
    budgetPeriod: conversationMetadata?.business_profile?.budgetPeriod,
    budgetTier,
    isColdStart,
    primaryProductIds,
    hasProductImages,
    AOV: aov,
    grossMarginPercent: margin,
    nicheCategory,
    hasPixel,
    pixelStatus,
    breakEvenROAS,
    breakEvenCPA,
  };
}

/**
 * Check if niche requires confirmation before running ads.
 * @param {string} nicheCategory
 * @returns {boolean}
 */
export function requiresNicheConfirmation(nicheCategory) {
  const normalized = (nicheCategory || "").toLowerCase();
  return SENSITIVE_NICHES.some((n) => normalized.includes(n));
}
