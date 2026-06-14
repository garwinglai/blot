"use client";

import { useEffect, useMemo, useCallback } from "react";
import usePlatformModKey from "@/hooks/usePlatformModKey";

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
}) {
  const combinedImages = useMemo(
    () => draftImages.map((i) => ({ ...i, isPersisted: false })),
    [draftImages]
  );

  // Platform-aware modifier label for the multi-select hint (⌘ on Mac, Ctrl else).
  const modKeyLabel = usePlatformModKey();

  // Keep selection consistent with the persistent working set: drop ids for
  // images that have left the row, and always keep one image selected as the
  // reference whenever the row is non-empty.
  useEffect(() => {
    const ids = combinedImages.map((i) => i.id);
    const idSet = new Set(ids);
    setMultiSelectOrder((prev) => {
      let next = prev.filter((id) => idSet.has(id));
      if (next.length === 0 && ids.length > 0) next = [ids[0]];
      return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
    });
    setActiveImageIds((prev) => {
      const next = new Set([...prev].filter((id) => idSet.has(id)));
      if (next.size === 0 && ids.length > 0) next.add(ids[0]);
      if (next.size === prev.size && [...next].every((id) => prev.has(id))) return prev;
      return next;
    });
  }, [combinedImages, setActiveImageIds, setMultiSelectOrder]);

  const handleThumbnailClick = useCallback(
    (image, event) => {
      const id = image.id;

      // Modifier key → toggle in/out of the multi-select (Cmd on Mac, Ctrl on
      // Windows; Alt also works), preserving pick order. Never deselect the last
      // image — the row always keeps one reference.
      if (event.altKey || event.metaKey || event.ctrlKey) {
        setMultiSelectOrder((prev) => {
          if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((x) => x !== id);
          return [...prev, id];
        });
        setActiveImageIds((prev) => {
          if (prev.has(id)) {
            if (prev.size === 1) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          }
          return new Set(prev).add(id);
        });
        return;
      }

      // Plain click → make this the sole reference image. When it's the only
      // image in the row and already active, allow unchecking it so the user
      // can send with no reference image. (The keep-one-selected effect only
      // re-runs when the image set changes, so this deselect persists.)
      if (combinedImages.length === 1 && activeImageIds.has(id)) {
        setActiveImageIds(new Set());
        setMultiSelectOrder([]);
        return;
      }
      setActiveImageIds(new Set([id]));
      setMultiSelectOrder([id]);
    },
    [combinedImages, activeImageIds, setActiveImageIds, setMultiSelectOrder]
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
    modKeyLabel,
  };
}
