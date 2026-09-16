"use client";

import { lazy, Suspense } from "react";
import { SkeletonRows } from "@/components/ui";

const ProductManagementPanel = lazy(
  () => import("@/components/features/home/HomeAssetsPanel/ProductManagementPanel")
);

export default function ProductsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      {/* pr-8 keeps the copy clear of the panel's close button. */}
      <div className="mb-3 px-1 pr-8">
        <h2 className="text-lg font-semibold text-ink">Products</h2>
        <p className="mt-1 text-[13px] text-slate leading-relaxed">
          The more product information added, the better. Blot uses your product data for campaign
          planning, analysis, and creative generation.
        </p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <Suspense
          fallback={<SkeletonRows rows={7} label="Loading products" className="px-3 pt-2" />}
        >
          <ProductManagementPanel />
        </Suspense>
      </div>
    </div>
  );
}
