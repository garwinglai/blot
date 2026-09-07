"use client";

import { PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The product's one image, big enough to actually judge.
 *
 * ⚠️ IT IS A SINGLE SLOT, NOT A GALLERY. Every ad Blot builds starts from the
 * first image on the product, so a second and third were never used for anything
 * — they only made the choice look optional. One slot, stated plainly, and the
 * line under it says what kind of photo earns its keep.
 */
export default function ProductImageField({ image, onPick, onClear }) {
  return (
    <div>
      {image ? (
        <div className="relative">
          <div className="w-full aspect-square rounded-xl overflow-hidden border border-silver/50 bg-silver/20">
            <img
              src={image.thumb_url || image.url}
              alt={image.name || image.file_name || "Product image"}
              className="w-full h-full object-contain"
              onError={(e) => {
                if (image.url && e.currentTarget.src !== image.url) e.currentTarget.src = image.url;
              }}
            />
          </div>
          <button
            type="button"
            onClick={onClear}
            aria-label="Remove image"
            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-coal text-cream flex items-center justify-center hover:bg-apricot transition-colors"
          >
            <XMarkIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPick}
          className="w-full aspect-square rounded-xl border border-dashed border-slate/25 flex flex-col items-center justify-center gap-2 text-slate hover:border-plum/40 hover:text-ink transition-colors"
        >
          <PhotoIcon className="w-7 h-7" />
          <span className="text-[12px]">Choose image</span>
        </button>
      )}

      {image && (
        <button
          type="button"
          onClick={onPick}
          className="mt-2 w-full px-3 py-1.5 text-[12px] font-medium text-plum border border-slate/15 rounded-lg hover:bg-plum/5 hover:border-plum/40 transition-colors"
        >
          Change image
        </button>
      )}

      <p className="mt-2 text-[11px] text-slate leading-snug">
        One photo, and it is the one Blot builds every ad from. A clean shot of the product on no
        background works best.
      </p>
    </div>
  );
}
