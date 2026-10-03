"use client";

import { BrandKitSection, TABS } from "@/components/features/settings/BrandKitSection";
import { DrawerBoundary } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

// panelData arrives from ContextPanel — reading from the workspace context
// directly would pick up the wrong panel's data while this panel is hidden
// but mounted alongside other persistent panels.
//
// Derived from TABS, not retyped, so a new tab is reachable by deep link
// instead of silently falling through to "business".
const CURRENT_TABS = new Set(TABS.map((t) => t.key));

// Renamed tabs, still reachable by their old keys. A stored panelData.tab
// outlives the rename (chat cards, saved links), and falling through to
// "business" would drop someone on the wrong page with no sign anything moved.
const LEGACY_TABS = {
  industry: "business", // industry/AOV/margin had their own tab; folded into Business
  creative: "avatar",   // "Creative Voice" split into Voice + Avatar, both now in Business Context
  voice: "avatar",      // voice examples are facts now (business_facts brand_words)
  images: "brand",      // the crawled-image grid is gone; Creatives owns those pictures
};

function mapLegacyTab(tab) {
  if (CURRENT_TABS.has(tab)) return tab;
  return LEGACY_TABS[tab] || "business";
}

export default function BrandKitPanel({ panelData }) {
  const initialTab = mapLegacyTab(panelData?.tab);

  // BrandKitSection owns the whole height: its title, website row and tabs stay put and only
  // its body scrolls. @container sits here so every block inside shares one width breakpoint.
  // DrawerBoundary keeps a drawer (adding a Business Context fact) inside this panel rather than
  // over the whole workspace.
  return (
    <DrawerBoundary className="@container flex flex-col h-full">
      <BrandKitSection initialTab={initialTab} />
    </DrawerBoundary>
  );
}
