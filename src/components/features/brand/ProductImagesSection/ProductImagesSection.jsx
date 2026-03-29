"use client";

import useSWR from "swr";
import ProductImageCard from "./ProductImageCard";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Fetcher for SWR - same key as useAssets for cache sharing
const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

export function ProductImagesSection({ hideAssetLink } = {}) {
  const { data: assets = [], isLoading } = useSWR("assets", fetchAssets, {
    revalidateOnFocus: false,
  });
  const { openPanel } = useWorkspace();

  // Find product and lifestyle images (not general, not logo)
  const productImages = assets.filter((a) =>
    ["product", "lifestyle"].includes(a.asset_category)
  );

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="aspect-square bg-silver/50 rounded-lg animate-pulse"
            />
          ))}
        </div>
        <p className="text-sm text-slate">Loading product images...</p>
      </div>
    );
  }

  if (productImages.length === 0) {
    return (
      <div className="text-center py-6 px-4 bg-silver/10 rounded-lg border-2 border-dashed border-silver">
        <p className="text-sm text-slate mb-2">No images found</p>
        <p className="text-xs text-slate/70">
          {hideAssetLink
            ? "Import from your website to detect product shots."
            : <>Import from your website above to detect product shots, or{" "}
              <button type="button" onClick={() => openPanel("assets")} className="text-plum hover:underline">
                upload in Assets
              </button>
            </>
          }
        </p>
      </div>
    );
  }

  // Show up to 3 images in the preview
  const previewImages = productImages.slice(0, 3);
  const hasMore = productImages.length > 3;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {previewImages.map((img) => (
          <ProductImageCard key={img.id} img={img} />
        ))}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-slate">
          {productImages.length} {productImages.length === 1 ? "image" : "images"} found
        </p>
        {!hideAssetLink && (
          <button
            type="button"
            onClick={() => openPanel("assets")}
            className="text-xs text-plum hover:underline"
          >
            {hasMore ? `View all ${productImages.length}` : "Manage in Assets"} →
          </button>
        )}
      </div>
    </div>
  );
}
