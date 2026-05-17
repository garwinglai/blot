"use client";

import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

// panelData arrives from ContextPanel — reading from the workspace context
// directly would pick up the wrong panel's data while this panel is hidden
// but mounted alongside other persistent panels.
export default function BrandKitPanel({ panelData }) {
  const initialTab = panelData?.tab === "industry" ? "industry" : "brand";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection initialTab={initialTab} />
      </div>
    </div>
  );
}
