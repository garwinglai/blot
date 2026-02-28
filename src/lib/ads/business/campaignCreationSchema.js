/**
 * Campaign creation intake schema.
 * Defines required fields and collection order for propose_campaign_draft.
 * Blot collects these BEFORE proposing a draft.
 *
 * Order: 1) budget, 2) objective, 3) brand kit, 4) audience type, 5) product images
 */

/** @typedef {"budget" | "objective" | "brand_kit" | "audience_type" | "product_images"} IntakeStep */

/** Collection order — ask in this sequence. */
export const INTAKE_ORDER = [
  "budget",
  "objective",
  "brand_kit",
  "audience_type",
  "product_images",
];

/** @typedef {{ url: string, imageName: string }} ProductImage */

/** @typedef {Object} BrandKitIntake
 * @property {string} [brandAudience] - target_audience from kit
 * @property {Array<{hex:string,label?:string,role?:string}>} [colours]
 * @property {Array<{family:string,role?:string}>} [typography]
 * @property {string[]} [wordsToAvoid]
 * @property {string} [businessDescription]
 * @property {string} [industry]
 * @property {string[]} [voice] - brand_voice
 */

/** @typedef {Object} IntakeState
 * @property {number} [budgetCents] - Daily budget in cents (or daily equivalent)
 * @property {string} [objective] - Meta objective (OUTCOME_LEADS, OUTCOME_SALES, etc.)
 * @property {BrandKitIntake|null} [brandKit] - From kit when set up; null if none
 * @property {"fresh"|"lookalike"|null} [audienceType]
 * @property {ProductImage[]} [productImages] - User-uploaded/selected images for campaign
 * @property {boolean} [hasNoImages] - User explicitly said no images
 * @property {boolean} [productImagesConfirmed] - User confirmed pre-uploaded images
 */

/**
 * Get the next intake step to collect based on current state.
 * @param {IntakeState} state - From conversation.metadata.business_profile + brandContext
 * @returns {IntakeStep | null} Next step, or null if all complete
 */
export function getNextIntakeStep(state) {
  if (state?.budgetCents == null || state.budgetCents <= 0) return "budget";
  // Objective skipped for now — collected later; fall through to brand_kit
  if (state?.brandKit == null) return "brand_kit";
  if (!state?.audienceType) return "audience_type";
  const hasProductImages = Array.isArray(state?.productImages) && state.productImages.length > 0;
  if (state?.hasNoImages !== true && !hasProductImages) return "product_images";
  if (hasProductImages && !state?.productImagesConfirmed) return "product_images";
  return null;
}

/**
 * Check if intake is complete (all steps satisfied).
 * @param {IntakeState} state
 * @returns {boolean}
 */
export function isIntakeComplete(state) {
  return getNextIntakeStep(state) === null;
}

/**
 * Get all missing intake steps (for batch-question flow).
 * @param {IntakeState} state
 * @returns {IntakeStep[]}
 */
export function getMissingIntakeSteps(state) {
  const missing = [];
  if (state?.budgetCents == null || state.budgetCents <= 0) missing.push("budget");
  if (!state?.objective) missing.push("objective");
  if (state?.brandKit == null) missing.push("brand_kit");
  if (!state?.audienceType) missing.push("audience_type");
  const hasProductImages = Array.isArray(state?.productImages) && state.productImages.length > 0;
  if (state?.hasNoImages !== true && !hasProductImages) missing.push("product_images");
  else if (hasProductImages && !state?.productImagesConfirmed) missing.push("product_images");
  return missing;
}

/**
 * Build BrandKitIntake from full BrandKit (from buildBrandKit).
 * @param {import("@/lib/brand/schema").BrandKit|null} kit
 * @returns {BrandKitIntake|null}
 */
export function brandKitToIntake(kit) {
  if (!kit) return null;
  return {
    brandAudience: kit.target_audience ?? undefined,
    colours: Array.isArray(kit.colors) ? kit.colors : [],
    typography: Array.isArray(kit.typography) ? kit.typography : [],
    wordsToAvoid: Array.isArray(kit.words_to_avoid) ? kit.words_to_avoid : [],
    businessDescription: kit.business_description ?? undefined,
    industry: kit.industry ?? kit.industry_category ?? undefined,
    voice: Array.isArray(kit.brand_voice) ? kit.brand_voice : [],
  };
}
