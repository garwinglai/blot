/**
 * Map Meta's CTA enum values to display labels.
 * Reference: https://developers.facebook.com/docs/marketing-api/reference/ad-creative-link-data-call-to-action
 *
 * Used by placement preview components; safe to extend as we onboard
 * additional CTAs.
 */
export const CTA_LABELS = {
  SHOP_NOW: "Shop Now",
  LEARN_MORE: "Learn More",
  SIGN_UP: "Sign Up",
  SUBSCRIBE: "Subscribe",
  ORDER_NOW: "Order Now",
  GET_OFFER: "Get Offer",
  GET_QUOTE: "Get Quote",
  CONTACT_US: "Contact Us",
  DOWNLOAD: "Download",
  BOOK_TRAVEL: "Book Now",
  APPLY_NOW: "Apply Now",
  WATCH_MORE: "Watch More",
  LISTEN_NOW: "Listen Now",
  DONATE_NOW: "Donate",
  PLAY_GAME: "Play Game",
  INSTALL_NOW: "Install Now",
  USE_APP: "Open App",
  SEND_MESSAGE: "Send Message",
};

export function ctaLabel(cta) {
  if (!cta) return null;
  return CTA_LABELS[cta] || cta.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
