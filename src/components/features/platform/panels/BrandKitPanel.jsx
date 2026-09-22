"use client";

import { BrandKitSection, TABS } from "@/components/features/settings/BrandKitSection";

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
  creative: "voice",    // "Creative Voice" split into Voice + Avatar
  customers: "audience",
  images: "brand",      // the crawled-image grid is gone; Creatives owns those pictures
};

function mapLegacyTab(tab) {
  if (CURRENT_TABS.has(tab)) return tab;
  return LEGACY_TABS[tab] || "business";
}

export default function BrandKitPanel({ panelData }) {
  const initialTab = mapLegacyTab(panelData?.tab);

  // The title sits outside the scroll area, so it stays visible on long tabs.
  // pr-10 keeps it clear of the panel's close button (absolute top-3 right-3).
  // @container is on the outer div so the header shares the section's width
  // breakpoint and their left edges line up.
  return (
    <div className="@container flex flex-col h-full overflow-hidden">
      <div className="shrink-0 pl-4 @min-[480px]:pl-8 pr-10 pt-3 pb-1">
        <h2 className="text-lg font-semibold text-ink">Brand Kit</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection initialTab={initialTab} />
      </div>
    </div>
  );
}
