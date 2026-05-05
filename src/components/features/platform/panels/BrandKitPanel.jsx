"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

export default function BrandKitPanel() {
  const { panelData } = useWorkspace();
  const initialTab = panelData?.tab === "industry" ? "industry" : "brand";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection initialTab={initialTab} />
      </div>
    </div>
  );
}
