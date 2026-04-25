"use client";

import { BrandKitSection } from "@/components/features/settings/BrandKitSection";

export default function BrandKitPanel() {
  return (
    <div className="flex flex-col h-full overflow-y-auto px-4 pt-6">
      <h2 className="text-lg font-semibold text-ink mb-4">Brand Kit</h2>
      <BrandKitSection />
    </div>
  );
}
