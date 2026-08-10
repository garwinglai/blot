"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * The logo tile once one exists: image, remove control, and the actions that
 * change it. Kept separate so LogoSection stays a thin state switch.
 */
export default function LogoPreview({
  logo,
  isUploading,
  hideAssetLink,
  onReplace,
  onDelete,
  onOpenAssets,
}) {
  return (
    <div>
      <div className="relative w-32">
        <div className="w-32 aspect-square bg-silver/30 rounded-lg overflow-hidden flex items-center justify-center p-4">
          <img
            src={logo.url}
            alt={logo.file_name}
            className="w-full h-full object-contain"
          />
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete logo"
          title="Delete logo"
          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-coal text-cream flex items-center justify-center hover:bg-apricot transition-colors"
        >
          <XMarkIcon className="w-3.5 h-3.5" />
        </button>
      </div>
      <p className="text-sm font-medium text-ink mt-2">{logo.file_name}</p>
      <div className="flex items-center gap-3 mt-1">
        <button
          type="button"
          onClick={onReplace}
          disabled={isUploading}
          className="text-xs text-plum hover:underline disabled:opacity-50"
        >
          {isUploading ? "Uploading..." : "Upload a new one"}
        </button>
        {!hideAssetLink && (
          <button
            type="button"
            onClick={onOpenAssets}
            className="text-xs text-slate hover:text-plum"
          >
            View in Assets →
          </button>
        )}
      </div>
    </div>
  );
}
