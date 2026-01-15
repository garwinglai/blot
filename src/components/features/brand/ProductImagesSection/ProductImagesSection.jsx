"use client";

import Link from "next/link";
import useSWR from "swr";

// Fetcher for SWR - same key as useAssets for cache sharing
const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

// Category display names
const CATEGORY_LABELS = {
  product: "Product",
  hero: "Hero",
  lifestyle: "Lifestyle",
  screenshot: "Screenshot",
};

export function ProductImagesSection() {
  // Use SWR with same "assets" key so cache is shared with useAssets
  const { data: assets = [], isLoading } = useSWR("assets", fetchAssets, {
    revalidateOnFocus: false,
  });

  // Find product images (product, hero, lifestyle, screenshot categories)
  const productImages = assets.filter((a) =>
    ["product", "hero", "lifestyle", "screenshot"].includes(a.asset_category)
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
        <p className="text-sm text-slate mb-2">No product images found</p>
        <p className="text-xs text-slate/70">
          Import from your website above to detect product shots, or{" "}
          <Link href="/brand/assets" className="text-plum hover:underline">
            upload in Assets
          </Link>
        </p>
      </div>
    );
  }

  // Show up to 5 images in the preview
  const previewImages = productImages.slice(0, 5);
  const hasMore = productImages.length > 5;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-2">
        {previewImages.map((img) => (
          <div
            key={img.id}
            className="relative aspect-square bg-silver/20 rounded-lg overflow-hidden group"
          >
            <img
              src={img.url}
              alt={img.description || img.file_name}
              className="w-full h-full object-cover"
            />
            {/* Category badge */}
            {img.asset_category && CATEGORY_LABELS[img.asset_category] && (
              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider bg-black/60 text-white rounded">
                {CATEGORY_LABELS[img.asset_category]}
              </span>
            )}
            {/* Hover overlay with description */}
            {img.description && (
              <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
                <p className="text-[10px] text-white text-center line-clamp-3">
                  {img.description}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-slate">
          {productImages.length} product {productImages.length === 1 ? "image" : "images"} found
        </p>
        <Link
          href="/brand/assets"
          className="text-xs text-plum hover:underline"
        >
          {hasMore ? `View all ${productImages.length}` : "Manage in Assets"} →
        </Link>
      </div>
    </div>
  );
}
