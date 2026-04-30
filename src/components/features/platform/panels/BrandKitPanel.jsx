"use client";

import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

export default function BrandKitPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Brand Kit</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <BrandKitSection />
      </div>
    </div>
  );
}
