/**
 * Creative placement playbook — where each element goes (ad display vs on image).
 * Used by generateCreativeBatch for deterministic suggestions.
 * CTA: Meta button only (never on image). Primary text: Meta native only (never on image).
 *
 * @see Meta link_data: message, name, call_to_action
 */

export const PLAYBOOK_META = {
  summary: "Which words belong on the picture and which belong in the ad itself. The button text and the main caption are always Meta's own fields, never painted into the image.",
  usedFor: "Sets which button options are allowed for each campaign goal, and keeps ad wording out of artwork where it could not be edited or swapped later.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta link_data API", url: "https://developers.facebook.com/docs/marketing-api/reference/ad-creative-link-data/", accessed: "2026-01-15" },
  ],
  valuesToVerify: ["META_CTA_TYPES"],
};

/** Meta's exact CTA button types — use these for deterministic alignment. */
export const META_CTA_TYPES = {
  OUTCOME_SALES: ["SHOP_NOW", "GET_OFFER", "SUBSCRIBE", "ADD_TO_CART", "BUY_NOW"],
  OUTCOME_LEADS: ["LEARN_MORE", "SIGN_UP", "GET_QUOTE", "CONTACT_US", "BOOK_NOW", "DOWNLOAD"],
  OUTCOME_TRAFFIC: ["LEARN_MORE", "SHOP_NOW", "SIGN_UP"],
  OUTCOME_ENGAGEMENT: ["LEARN_MORE", "SIGN_UP", "WATCH_MORE"],
  OUTCOME_AWARENESS: ["LEARN_MORE", "SIGN_UP"],
};

/** Display names for Meta CTA types (for UI). */
export const META_CTA_DISPLAY = {
  LEARN_MORE: "Learn More",
  SHOP_NOW: "Shop Now",
  SIGN_UP: "Sign Up",
  SUBSCRIBE: "Subscribe",
  CONTACT_US: "Contact Us",
  GET_OFFER: "Get Offer",
  BOOK_NOW: "Book Now",
  APPLY_NOW: "Apply Now",
  DOWNLOAD: "Download",
  WATCH_MORE: "Watch More",
  GET_QUOTE: "Get Quote",
  BUY_NOW: "Buy Now",
  ADD_TO_CART: "Add to Cart",
  SEND_MESSAGE: "Send Message",
  OPEN_LINK: "Open Link",
};

/**
 * Recommended placement by element. Blot uses this before generating creative batch.
 * Group 1 = Meta ad display (native fields). Group 2 = Recommended on image.
 */
export const PLACEMENT_BY_ELEMENT = {
  hooks: {
    primary: "ad_display", // Opening of primary text (message)
    on_image: "recommended", // Short hooks (≤7 words) — use for image overlay to stop scroll
    max_chars_primary: 125,
    max_words_on_image: 7,
  },
  headlines: {
    primary: "ad_display", // link_data.name (native headline)
    on_image: "recommended", // Short (≤40 chars) — bold hero message on image
    max_chars: 40,
  },
  primary_text: {
    primary: "ad_display", // message only — NEVER on image
    on_image: "never",
  },
  cta: {
    primary: "ad_display", // Meta CTA button only
    on_image: "never", // CTA must be Meta's native button
  },
};

/** Group 1: Items on ad display (Meta native fields). */
export const GROUP_AD_DISPLAY = ["primary_text", "headlines", "cta"];

/** Group 2: Items recommended on image (burned into creative). */
export const GROUP_ON_IMAGE = ["hooks", "headlines"];

/** Get CTAs for objective (Meta types). */
export function getMetaCTAsForObjective(objective) {
  return META_CTA_TYPES[objective] || META_CTA_TYPES.OUTCOME_LEADS;
}

/** Get display name for Meta CTA type. */
export function getCTADisplayName(metaType) {
  return META_CTA_DISPLAY[metaType] || metaType;
}
