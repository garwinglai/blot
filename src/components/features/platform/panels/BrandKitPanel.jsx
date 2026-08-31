"use client";

import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

// panelData arrives from ContextPanel — reading from the workspace context
// directly would pick up the wrong panel's data while this panel is hidden
// but mounted alongside other persistent panels.
//
// Legacy panelData.tab values from before the 3-tab refactor:
//   "industry" → industry/AOV/margin lived in its own top-level tab; now
//                merged into the Business tab.
//   "brand"    → still routes to the Brand tab.
// Unknown values fall through to the default ("business").
const CURRENT_TABS = new Set(["business", "brand", "voice", "avatar", "audience"]);

// Renamed tabs, still reachable by their old keys. A stored panelData.tab
// outlives the rename (chat cards, saved links), and falling through to
// "business" would drop someone on the wrong page with no sign anything moved.
const LEGACY_TABS = {
  industry: "business", // industry/AOV/margin had their own tab; folded into Business
  creative: "voice",    // "Creative Voice" split into Voice + Avatar
  customers: "audience",
};

function mapLegacyTab(tab) {
  if (CURRENT_TABS.has(tab)) return tab;
  return LEGACY_TABS[tab] || "business";
}

export default function BrandKitPanel({ panelData }) {
  const initialTab = mapLegacyTab(panelData?.tab);

  // ⚠️ THIS WAS THE ONE PANEL WITH NO NAME ON IT. Every other panel opens with
  // its title on the first frame; this one opened straight into the import box,
  // so the only thing telling you where you were was the rail behind it. The
  // title sits outside the scroll area, like Settings and Guides, so it survives
  // scrolling to the bottom of a long tab. pr-10 keeps it clear of the panel's
  // close button, which is absolutely positioned at top-3 right-3.
  //
  // @container moved up here from the scroll div so the header can share the
  // section's own width breakpoint and their left edges line up.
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
