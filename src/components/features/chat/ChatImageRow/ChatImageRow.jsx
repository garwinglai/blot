"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import ChatImageRowThumbnail from "./ChatImageRowThumbnail";

export default function ChatImageRow({
  images,
  activeImageIds,
  multiSelectOrder,
  onThumbnailClick,
  onRemove,
  getSelectionNumber,
}) {
  // Assets only. Products are represented as inline @mention tokens in the
  // composer (not thumbnails), so the row is purely the user's creative assets.
  // We still filter defensively in case a restored draft carries an older
  // product entry.
  const assets = useMemo(
    () => images.filter((img) => !(img.productId && img.productTitle)),
    [images],
  );

  return (
    <AnimatePresence>
      {assets.length > 0 && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeInOut" }}
          className="overflow-hidden"
        >
          <div
            className="flex items-center gap-2.5 overflow-x-auto px-1.5 pt-1 pb-1.5
              [&::-webkit-scrollbar]:h-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-slate/20
              [&::-webkit-scrollbar-thumb]:rounded-full
              hover:[&::-webkit-scrollbar-thumb]:bg-slate/40"
          >
            <AnimatePresence mode="popLayout">
              {assets.map((img) => (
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
        </motion.div>
      )}
    </AnimatePresence>
  );
}
