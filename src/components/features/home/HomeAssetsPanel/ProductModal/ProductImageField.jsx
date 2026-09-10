"use client";

import { PhotoIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Button, IconButton } from "@/components/ui";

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
          {/* Rides the corner of the thumbnail, so it carries a surface of its
              own rather than `bg-coal`, which does not flip and left a near-black
              disc on a near-black page in dark mode. */}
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
