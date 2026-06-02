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
  // Products always render first, then assets — distinguished by the type badge.
  const { products, assets } = useMemo(() => {
    const products = [];
    const assets = [];
    for (const img of images) {
      if (img.productId && img.productTitle) products.push(img);
      else assets.push(img);
    }
    return { products, assets };
  }, [images]);

  return (
    <AnimatePresence>
      {images.length > 0 && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeInOut" }}
          className="overflow-hidden"
        >
          <div
            className="flex items-center gap-2.5 overflow-x-auto px-1.5 py-1.5
              [&::-webkit-scrollbar]:h-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-slate/20
              [&::-webkit-scrollbar-thumb]:rounded-full
              hover:[&::-webkit-scrollbar-thumb]:bg-slate/40"
          >
            <AnimatePresence mode="popLayout">
              {products.map((img) => (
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

            {products.length > 0 && assets.length > 0 && (
              <div className="self-stretch w-px flex-shrink-0 bg-slate/20" />
            )}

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
