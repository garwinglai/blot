"use client";

import HomeAssetsPanel from "@/components/features/home/HomeAssetsPanel";

export default function AssetsPanel({ panelData }) {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Assets</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <HomeAssetsPanel highlightUpload={panelData?.fromChecklist} />
      </div>
    </div>
  );
}
