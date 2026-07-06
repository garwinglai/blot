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
function mapLegacyTab(tab) {
  if (tab === "industry") return "business";
  if (tab === "brand" || tab === "business" || tab === "creative" || tab === "customers") return tab;
  return "business";
}

export default function BrandKitPanel({ panelData }) {
  const initialTab = mapLegacyTab(panelData?.tab);

  return (
    <div className="flex flex-col h-full overflow-hidden py-3">
      <div className="@container flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection initialTab={initialTab} />
      </div>
    </div>
  );
}
