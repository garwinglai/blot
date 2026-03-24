"use client";

import useSWR from "swr";
import BrandColorsSection from "@/components/features/brand/BrandColorsSection/BrandColorsSection";

const fetchAssets = async () => {
  const response = await fetch("/api/assets");
  if (!response.ok) throw new Error("Failed to fetch assets");
  const data = await response.json();
  return data.assets || [];
};

export default function BrandPreviewSection({ colors, onUpdateColors, shopifyProducts = [] }) {
  const { data: assets = [] } = useSWR("assets", fetchAssets, { revalidateOnFocus: false });

  const logo = assets.find((a) => a.is_logo);
  const scrapedImages = assets.filter((a) => ["product", "lifestyle"].includes(a.asset_category));

  // Merge scraped images with Shopify product images (scraped first, Shopify fills gaps)
  const shopifyImages = shopifyProducts
    .filter((p) => p.image_url)
    .map((p) => ({ id: p.shopify_product_id, url: p.image_url, file_name: p.title }));
  const allImages = scrapedImages.length > 0 ? scrapedImages : shopifyImages;
  const previewImages = allImages.slice(0, 4);

  return (
    <div className="space-y-6 text-left">
      <div>
        <h3 className="text-sm font-medium text-ink mb-3">Brand Colors</h3>
        <BrandColorsSection colors={colors} onUpdate={onUpdateColors} />
      </div>

      <div>
        <h3 className="text-sm font-medium text-ink mb-3">Logo</h3>
        <LogoPreview logo={logo} />
      </div>

      {previewImages.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-ink mb-3">
            {scrapedImages.length > 0 ? "Product Images" : "Products from Shopify"}
          </h3>
          <ImageGrid images={previewImages} totalCount={allImages.length} />
        </div>
      )}
    </div>
  );
}

function LogoPreview({ logo }) {
  if (!logo) {
    return (
      <div className="flex items-center gap-3">
        <div className="w-16 h-16 bg-silver/30 rounded-lg border-2 border-dashed border-silver flex items-center justify-center">
          <span className="text-slate text-[10px]">No logo</span>
        </div>
        <p className="text-xs text-slate">You can upload a logo inside the platform.</p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="w-16 h-16 bg-silver/30 rounded-lg overflow-hidden flex items-center justify-center">
        <img src={logo.url} alt={logo.file_name} className="max-w-full max-h-full object-contain" />
      </div>
      <p className="text-xs text-slate">{logo.file_name}</p>
    </div>
  );
}

function ImageGrid({ images, totalCount }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-4 gap-2">
        {images.map((img) => (
          <div key={img.id} className="aspect-square bg-silver/20 rounded-lg overflow-hidden">
            <img src={img.url} alt={img.description || img.file_name} className="w-full h-full object-cover" />
          </div>
        ))}
      </div>
      {totalCount > 4 && (
        <p className="text-xs text-slate">+{totalCount - 4} more — view inside the platform</p>
      )}
    </div>
  );
}
