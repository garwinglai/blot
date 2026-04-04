"use client";

import { AnimatePresence } from "motion/react";
import ChatImageRowThumbnail from "./ChatImageRowThumbnail";

/**
 * Groups product images under a shared label with a subtle border.
 */
export default function ProductImageGroup({
  productTitle,
  images,
  activeImageIds,
  multiSelectOrder,
  onThumbnailClick,
  onRemove,
  getSelectionNumber,
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] text-ink/50 font-medium truncate max-w-[160px] pl-0.5">
        {productTitle}
      </span>
      <div className="flex items-center gap-1.5 px-1.5 py-1 rounded-lg border border-slate/20 bg-slate/5">
        <AnimatePresence mode="popLayout">
          {images.map((img) => (
            <ChatImageRowThumbnail
              key={img.id}
              image={img}
              isActive={activeImageIds.has(img.id)}
              selectionNumber={getSelectionNumber(img.id)}
              onClick={onThumbnailClick}
              onRemove={onRemove}
              multiSelectOrder={multiSelectOrder}
            />
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
