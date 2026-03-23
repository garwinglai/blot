"use client";

import HomeAssetsPanel from "@/components/features/home/HomeAssetsPanel";

export default function AssetsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <h2 className="text-lg font-semibold text-ink mb-3 px-1">Assets</h2>
      <div className="flex-1 min-h-0">
        <HomeAssetsPanel />
      </div>
    </div>
  );
}
