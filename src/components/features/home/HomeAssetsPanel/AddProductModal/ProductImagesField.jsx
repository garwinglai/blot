"use client";

import { PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * Picked-but-not-yet-saved product images. Nothing is linked until the product
 * is created, so removing here is local state only — no API call.
 */
export default function ProductImagesField({ images, onPick, onRemove }) {
  if (images.length === 0) {
    return (
      <button
        type="button"
        onClick={onPick}
        className="w-full flex items-center justify-center gap-2 px-3 py-4 text-[12px] text-slate border border-dashed border-slate/25 rounded-lg hover:border-plum/40 hover:text-ink transition-colors"
      >
        <PhotoIcon className="w-4 h-4" />
        Choose images
      </button>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {images.map((img) => (
        <div key={img.id} className="relative w-14 h-14">
          <div className="w-full h-full rounded-lg overflow-hidden border border-slate/15 bg-silver/30">
            <img
              src={img.thumb_url || img.url}
              alt={img.name || img.file_name || "Product image"}
              className="w-full h-full object-contain"
            />
          </div>
          <button
            type="button"
            onClick={() => onRemove(img.id)}
            aria-label={`Remove ${img.name || img.file_name || "image"}`}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-coal text-cream flex items-center justify-center hover:bg-apricot transition-colors"
          >
            <XMarkIcon className="w-3 h-3" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={onPick}
        className="w-14 h-14 flex items-center justify-center text-slate border border-dashed border-slate/25 rounded-lg hover:border-plum/40 hover:text-ink transition-colors"
        aria-label="Add more images"
      >
        <PhotoIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
