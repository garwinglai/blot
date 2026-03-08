"use client";

import { ChevronRightIcon } from "@heroicons/react/24/outline";
import ImagesTabContent from "./ImagesTabContent";

export default function ExpandedPanel({
  images,
  focusedImage,
  focusedId,
  onFocusImage,
  onCollapse,
  getDisplayName,
  onSelectImageForChat,
  onDeleteImage,
  onSaveToAssets,
  isOriginalAsset,
}) {
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex items-center border-b border-slate/10 px-3 pt-2">
        <div className="flex-1 pb-2.5">
          <span className="text-sm font-medium text-ink">Images</span>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          className="mb-1 p-1.5 rounded-md text-slate hover:text-ink transition-colors"
          aria-label="Collapse panel"
        >
          <ChevronRightIcon className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        <ImagesTabContent
          images={images}
          focusedImage={focusedImage}
          focusedId={focusedId}
          onFocusImage={onFocusImage}
          getDisplayName={getDisplayName}
          onSelectImageForChat={onSelectImageForChat}
          onDeleteImage={onDeleteImage}
          onSaveToAssets={onSaveToAssets}
          isOriginalAsset={isOriginalAsset}
        />
      </div>
    </div>
  );
}
