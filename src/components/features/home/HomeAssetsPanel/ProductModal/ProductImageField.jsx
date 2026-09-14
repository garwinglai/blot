"use client";

import { PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Button, IconButton } from "@/components/ui";

/**
 * The product's one image, big enough to actually judge.
 *
 * A single slot, not a gallery, because every ad Blot builds starts from the
 * first image on the product.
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
          {/* The `surface` variant flips with the theme. `bg-coal` would not. */}
          <IconButton
            icon={XMarkIcon}
            label="Remove image"
            variant="surface"
            size="xs"
            round
            onClick={onClear}
            className="absolute -top-2 -right-2 hover:text-apricot-deep"
          />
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
        <Button variant="outline-plum" fullWidth onClick={onPick} className="mt-2">
          Change image
        </Button>
      )}

      <p className="mt-2 text-[11px] text-slate leading-snug">
        One photo, and it is the one Blot builds every ad from. A clean shot of the product on no
        background works best.
      </p>
    </div>
  );
}
