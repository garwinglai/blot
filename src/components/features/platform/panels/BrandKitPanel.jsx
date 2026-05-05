"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

export default function BrandKitPanel() {
  const { panelData, closePanel } = useWorkspace();
  const initialTab = panelData?.tab === "industry" ? "industry" : "brand";

  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center justify-end shrink-0 mb-2 px-1">
        <button
          type="button"
          onClick={closePanel}
          className="p-1 text-slate/60 hover:text-ink transition-colors rounded"
          aria-label="Close brand kit panel"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection initialTab={initialTab} />
      </div>
    </div>
  );
}
