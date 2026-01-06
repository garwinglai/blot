"use client";

import { useState } from "react";
import Image from "next/image";
import { PlusIcon, XMarkIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { AssetPicker } from "@/components/features/shared/AssetPicker";

/**
 * Shows attached assets for ad generation with ability to add/remove
 */
export default function AttachedAssets({
  assets = [],
  onAdd,
  onRemove,
  maxAssets = 3,
  disabled = false,
}) {
  const [showPicker, setShowPicker] = useState(false);

  const handleSelect = (asset) => {
    onAdd(asset);
    setShowPicker(false);
  };

  const excludeIds = assets.map((a) => a.id);

  return (
    <div className="flex items-center gap-2">
      {/* Label */}
      <div className="flex items-center gap-1.5 text-sm text-slate">
        <PhotoIcon className="w-4 h-4" />
        <span>Assets</span>
      </div>

      {/* Attached asset thumbnails */}
      <div className="flex items-center gap-2">
        {assets.map((asset) => (
          <div
            key={asset.id}
            className="relative w-10 h-10 rounded-lg overflow-hidden border border-charcoal/10 group"
          >
            <Image
              src={asset.url}
              alt={asset.name}
              fill
              className="object-cover"
              sizes="40px"
            />
            {!disabled && (
              <button
                onClick={() => onRemove(asset.id)}
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <XMarkIcon className="w-3 h-3 text-white" />
              </button>
            )}
          </div>
        ))}

        {/* Add button */}
        {assets.length < maxAssets && (
          <div className="relative">
            <button
              onClick={() => setShowPicker(true)}
              disabled={disabled}
              className="w-10 h-10 rounded-lg border-2 border-dashed border-charcoal/20 flex items-center justify-center hover:border-violet hover:bg-lavender/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <PlusIcon className="w-4 h-4 text-slate" />
            </button>

            {showPicker && (
              <AssetPicker
                onSelect={handleSelect}
                onClose={() => setShowPicker(false)}
                excludeIds={excludeIds}
                title="Add Reference Asset"
              />
            )}
          </div>
        )}
      </div>

      {/* Helper text */}
      {assets.length === 0 && (
        <span className="text-xs text-slate/60">
          Optional: Add up to {maxAssets} reference images
        </span>
      )}
    </div>
  );
}
