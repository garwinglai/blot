/*
 * Shared item model for the Getting Started checklist.
 *
 * Two surfaces render from this list: the corner pill
 * (GettingStartedChecklist) and the welcome tour (WelcomeOverlay) shown once
 * on the first visit after onboarding. Adding an item here puts it in both, so
 * they can never drift apart.
 *
 * `key` is the getting_started flag the click marks complete. Items with no
 * key are either derived server-side (Connect Meta, from the integrations
 * table) or only complete once the user actually does the thing (uploading a
 * first asset, as opposed to reviewing the ones onboarding already pulled in).
 */

export function buildItems(checklist) {
  const items = checklist?.items || {};
  const integrations = checklist?.integrations || {};
  return [
    { id: "brand", label: "Review brand kit", completed: !!items.brand_kit_reviewed, action: "panel", panel: "brandkit", key: "brand_kit_reviewed" },
    { id: "products", label: "Review products", completed: !!items.products_reviewed, action: "panel", panel: "products", key: "products_reviewed" },
    // Opening the panel counts as done only when onboarding already put assets
    // there to review. With an empty library the step is "upload something",
    // which the assets panel marks when an upload lands.
    { id: "assets", label: items.has_onboarding_assets ? "Review assets" : "Upload assets", completed: !!items.assets_uploaded, action: "panel", panel: "assets", panelData: { fromChecklist: true }, key: items.has_onboarding_assets ? "assets_uploaded" : null },
    { id: "plans", label: "See your drafts", completed: !!items.plans_viewed, action: "panel", panel: "campaigns", panelData: { listTab: "drafts" }, key: "plans_viewed" },
    // No key: this one ticks only when the integrations table says Meta is
    // really connected, never because the user opened the tab and left.
    { id: "meta", label: "Connect Meta", completed: !!integrations.meta, action: "panel", panel: "settings", panelData: { tab: "integrations" } },
    { id: "ads", label: "See your ads", completed: !!items.ads_viewed, action: "panel", panel: "campaigns", key: "ads_viewed" },
    { id: "research", label: "Try research", completed: !!items.research_viewed, action: "panel", panel: "research", key: "research_viewed" },
    { id: "campaign", label: "Create your first campaign + ↵", completed: !!items.first_campaign_created, action: "prefill", prompt: "I'd like to create a campaign for my product @", key: "first_campaign_created" },
    // Shown unconditionally. This used to be gated behind a live Meta
    // connection, which hid the last step from exactly the users who hadn't
    // gotten there yet — the checklist read as shorter than the job actually
    // is. Clicking it prefills the chat, and Blot handles the "no campaign
    // yet" case in conversation.
    { id: "campaign_analyze", label: "Analyze your campaign + ↵", completed: !!items.campaign_analyzed, action: "prefill", prompt: "Analyze my campaign performance", key: "campaign_analyzed" },
  ];
}

export function itemsById(checklist) {
  return Object.fromEntries(buildItems(checklist).map((item) => [item.id, item]));
}
