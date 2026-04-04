"use client";

import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import ChatImageRowThumbnail from "./ChatImageRowThumbnail";
import ProductImageGroup from "./ProductImageGroup";

export default function ChatImageRow({
  images,
  activeImageIds,
  multiSelectOrder,
  onThumbnailClick,
  onRemove,
  getSelectionNumber,
}) {
  // Group images: product images grouped together, standalone images separate
  const { groups, standalone } = useMemo(() => {
    const productMap = new Map();
    const standalone = [];
    for (const img of images) {
      if (img.productId && img.productTitle) {
        if (!productMap.has(img.productId)) {
          productMap.set(img.productId, { title: img.productTitle, images: [] });
        }
        productMap.get(img.productId).images.push(img);
      } else {
        standalone.push(img);
      }
    }
    return { groups: [...productMap.values()], standalone };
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
            className="flex items-end gap-2.5 overflow-x-auto px-1.5 pt-1.5
              [&::-webkit-scrollbar]:h-1.5
              [&::-webkit-scrollbar-track]:bg-transparent
              [&::-webkit-scrollbar-thumb]:bg-slate/20
              [&::-webkit-scrollbar-thumb]:rounded-full
              hover:[&::-webkit-scrollbar-thumb]:bg-slate/40"
          >
            {groups.map((group) => (
              <ProductImageGroup
                key={group.title}
                productTitle={group.title}
                images={group.images}
                activeImageIds={activeImageIds}
                multiSelectOrder={multiSelectOrder}
                onThumbnailClick={onThumbnailClick}
                onRemove={onRemove}
                getSelectionNumber={getSelectionNumber}
              />
            ))}
            <AnimatePresence mode="popLayout">
              {standalone.map((img) => (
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
