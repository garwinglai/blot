"use client";

import { useCallback } from "react";

/**
 * Returns the correct mention string for an image:
 * - Product images: @ProductTitle (whole group shares the same mention)
 * - Standalone assets: #assetname
 */
function mentionFor(img) {
  if (img.productTitle) return `@${img.productTitle}`;
  return `#${img.name}`;
}

export default function useChatImageRow({
  draftImages,
  setValue,
  setDraftImages,
  activeImageIds,
  setActiveImageIds,
  multiSelectOrder,
  setMultiSelectOrder,
  insertAssetMention,
  removeAssetMention,
}) {
  // The row holds exactly what is staged for the next message and nothing else.
  // It used to be seeded with images pulled back out of chat history, which is
  // where `isPersisted` came from; history now renders its own images on the
  // messages that carry them, so every thumbnail here is removable.
  const combinedImages = draftImages;

  // Clicking a thumbnail toggles its reference. Highlight is derived from the
  // message text (the thumbnail is highlighted exactly when its `#name` token is
  // present), so this handler just adds or removes that token — highlighting
  // drops the name into chat, unhighlighting takes it back out. Both plain and
  // modifier clicks toggle; several images can be tagged at once by clicking
  // each. The reconcile effect in useChatInput turns the resulting tokens back
  // into the active set + numbered badges.
  const handleThumbnailClick = useCallback(
    (image) => {
      if (activeImageIds.has(image.id)) removeAssetMention?.(image.name);
      else insertAssetMention?.(image.name);
    },
    [activeImageIds, insertAssetMention, removeAssetMention]
  );

  const handleRemoveDraft = useCallback(
    (imageId) => {
      const image = draftImages.find((i) => i.id === imageId);
      if (image) {
        const mention = mentionFor(image);
        // Only remove mention if no other draft image from the same product remains
        const othersFromSameProduct = image.productId && draftImages.some(
          (i) => i.productId === image.productId && i.id !== imageId
        );
        if (!othersFromSameProduct) {
          setValue((v) => v.replace(new RegExp(`\\s*${mention.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "g"), " ").trim());
        }
      }
      setDraftImages((prev) => prev.filter((i) => i.id !== imageId));
      setActiveImageIds((prev) => {
        const next = new Set(prev);
        next.delete(imageId);
        return next;
      });
      setMultiSelectOrder((prev) => prev.filter((x) => x !== imageId));
    },
    [draftImages, setValue, setDraftImages, setActiveImageIds, setMultiSelectOrder]
  );

  const getSelectionNumber = useCallback(
    (imageId) => {
      const idx = multiSelectOrder.indexOf(imageId);
      return idx >= 0 ? idx + 1 : null;
    },
    [multiSelectOrder]
  );

  return {
    combinedImages,
    activeImageIds,
    multiSelectOrder,
    handleThumbnailClick,
    handleRemoveDraft,
    getSelectionNumber,
  };
}
