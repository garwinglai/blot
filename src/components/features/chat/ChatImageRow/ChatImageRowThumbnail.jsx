"use client";

import { motion } from "motion/react";
import { XMarkIcon, ShoppingBagIcon, PhotoIcon } from "@heroicons/react/16/solid";

export default function ChatImageRowThumbnail({
  image,
  isActive,
  selectionNumber,
  onClick,
  onRemove,
  multiSelectOrder,
}) {
  const isProduct = Boolean(image.productId && image.productTitle);
  const TypeIcon = isProduct ? ShoppingBagIcon : PhotoIcon;
  const handleDragStart = (e) => {
    const payload = { id: image.id, url: image.url, name: image.name };

    // If part of a multi-select, encode all selected images
    if (multiSelectOrder?.includes(image.id) && multiSelectOrder.length > 1) {
      e.dataTransfer.setData("application/json", JSON.stringify(multiSelectOrder.map((id) => ({ id }))));
    } else {
      e.dataTransfer.setData("application/json", JSON.stringify(payload));
    }
    const triggerChar = image.productTitle ? "@" : "#";
    e.dataTransfer.setData("text/plain", image.productTitle ? `@${image.productTitle}` : `#${image.name}`);
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.8 }}
      transition={{ duration: 0.15 }}
      className="relative flex-shrink-0 group"
    >
      <button
        type="button"
        draggable
        title={isProduct ? image.productTitle : image.name}
        onDragStart={handleDragStart}
        onClick={(e) => onClick(image, e)}
        className={`w-11 h-11 rounded-lg overflow-hidden cursor-grab transition-shadow ${
          isActive
            ? "ring-2 ring-ink"
            : "ring-1 ring-ink/10"
        }`}
      >
        <img
          src={image.url}
          alt={image.name}
          className="w-full h-full object-cover"
          draggable={false}
        />
      </button>

      {/* Type badge — distinguishes products from assets */}
      <div className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-coal text-cream flex items-center justify-center pointer-events-none ring-1 ring-cream/30">
        <TypeIcon className="w-2.5 h-2.5" />
      </div>

      {/* Numbered badge for multi-select */}
      {selectionNumber != null && (
        <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-coal text-cream text-xs font-medium flex items-center justify-center pointer-events-none">
          {selectionNumber}
        </div>
      )}

      {/* Remove button for draft images */}
      {!image.isPersisted && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(image.id);
          }}
          className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-coal/80 text-cream flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
        >
          <XMarkIcon className="w-3 h-3" />
        </button>
      )}
    </motion.div>
  );
}
