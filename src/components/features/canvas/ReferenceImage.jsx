"use client";

import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The reference image an AI edit gets alongside the picture being edited — a
 * style to match, a product to place, a layout to follow.
 *
 * It comes out of the user's own asset library via the same picker "Add image"
 * uses (which has upload built in), so a reference is a real asset they already
 * own rather than a one-off file this panel alone knows about. The parent owns
 * the modal and hands back the asset.
 */
export default function ReferenceImage({ url, disabled, onPick, onClear }) {
  return (
    <div className="pt-1 space-y-1.5">
      <p className="text-[11px] text-slate/60">Reference image</p>

      {url ? (
        <div className="relative w-14 h-14">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Reference"
            className="w-14 h-14 rounded-lg object-cover border border-slate/20"
          />
          <button
            type="button"
            onClick={onClear}
            aria-label="Remove reference image"
            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-coal/80 text-cream flex items-center justify-center hover:bg-coal transition-colors"
          >
            <XMarkIcon className="w-3 h-3" strokeWidth={2.5} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPick}
          disabled={disabled}
          aria-label="Choose a reference image"
          className="w-14 h-14 rounded-lg border border-dashed border-slate/30 text-slate/60 flex items-center justify-center hover:border-plum hover:text-plum transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-slate/30 disabled:hover:text-slate/60"
        >
          <PlusIcon className="w-5 h-5" />
        </button>
      )}

      <p className="text-[11px] text-slate/60 leading-snug">
        {url
          ? "Say what to take from it, like use this style or put this product in the scene."
          : "Pick an image for Blot to reference on every edit, like a style or a product."}
      </p>
    </div>
  );
}
