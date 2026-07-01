"use client";

import { lazy, Suspense } from "react";

const ProductManagementPanel = lazy(() =>
  import("@/components/features/home/HomeAssetsPanel/ProductManagementPanel")
);

export default function ProductsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Products</h2>
        <p className="mt-1 text-[12px] text-slate/70 leading-snug">
          This is what you sell. Blot uses each product&apos;s price, margin, description, and images to plan campaigns, write ad copy, and build creatives. The more accurate and complete this is, the better Blot&apos;s decisions.
        </p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <Suspense fallback={<div className="flex-1 flex items-center justify-center text-[13px] text-slate/50">Loading...</div>}>
          <ProductManagementPanel />
        </Suspense>
      </div>
    </div>
  );
}
