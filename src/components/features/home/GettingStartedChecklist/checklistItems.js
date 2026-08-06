/*
 * Shared item model for the Getting Started checklist.
 *
 * Two surfaces render from this list: the corner pill
 * (GettingStartedChecklist) and the inline welcome list (WelcomeChecklist)
 * shown once on the first home visit after onboarding. Adding an item here
 * puts it in both, so they can never drift apart.
 */

// Shared between the inline welcome list and the corner pill so motion can
// animate one into the other when the user leaves the welcome screen.
export const CHECKLIST_LAYOUT_ID = "getting-started-checklist";

export function buildItems(checklist) {
  const items = checklist?.items || {};
  const integrations = checklist?.integrations || {};
  return [
    { id: "brand", label: "Review brand kit", completed: !!items.brand_kit_reviewed, action: "panel" },
    { id: "meta", label: "Connect Meta", completed: !!integrations.meta, action: "settings" },
    { id: "assets", label: items.has_onboarding_assets ? "Review assets" : "Upload assets", completed: !!items.assets_uploaded, action: "assets", reviewMode: !!items.has_onboarding_assets },
    { id: "products", label: "Review products", completed: !!items.products_reviewed, action: "products" },
    { id: "campaign", label: "Create your first campaign + ↵", completed: !!items.first_campaign_created, action: "prefill", prompt: "I'd like to create a campaign for my product @", key: "first_campaign_created" },
    // Shown unconditionally. This used to be gated behind a live Meta
    // connection, which hid the last step from exactly the users who hadn't
    // gotten there yet — the checklist read as shorter than the job actually
    // is. Clicking it prefills the chat, and Blot handles the "no campaign
    // yet" case in conversation.
    { id: "campaign_analyze", label: "Analyze your campaign + ↵", completed: !!items.campaign_analyzed, action: "prefill", prompt: "Analyze my campaign performance", key: "campaign_analyzed" },
  ];
}
