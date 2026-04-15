"use client";

import { lazy, Suspense } from "react";

const ProductManagementPanel = lazy(() =>
  import("@/components/features/home/HomeAssetsPanel/ProductManagementPanel")
);

export default function ProductsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Products</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <Suspense fallback={<div className="flex-1 flex items-center justify-center text-[13px] text-slate/50">Loading...</div>}>
          <ProductManagementPanel />
        </Suspense>
      </div>
    </div>
  );
}
