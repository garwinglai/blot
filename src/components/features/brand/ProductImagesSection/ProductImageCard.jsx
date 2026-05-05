"use client";

const CATEGORY_LABELS = {
  product: "Product",
  hero: "Hero",
};

export default function ProductImageCard({ img }) {
  return (
    <div className="relative bg-silver/20 rounded-lg overflow-hidden group">
      <div className="aspect-square">
        <img
          src={img.url}
          alt={img.description || img.file_name}
          className="w-full h-full object-cover"
        />
        {img.asset_category && CATEGORY_LABELS[img.asset_category] && (
          <span className="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider bg-black/60 text-white rounded">
            {CATEGORY_LABELS[img.asset_category]}
          </span>
        )}
        {img.description && (
          <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
            <p className="text-[10px] text-white text-center line-clamp-3">
              {img.description}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
