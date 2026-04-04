"use client";

import { useState, useMemo, useCallback } from "react";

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
  chatImages,
  draftImages,
  value,
  setValue,
  setDraftImages,
  inputRef,
  pendingCursorRef,
}) {
  const [activeImageIds, setActiveImageIds] = useState(new Set());
  const [multiSelectOrder, setMultiSelectOrder] = useState([]);

  const persistedUrlSet = useMemo(
    () => new Set(chatImages.map((i) => i.url)),
    [chatImages]
  );

  const combinedImages = useMemo(() => {
    const deduped = draftImages.filter((d) => !persistedUrlSet.has(d.url));
    return [
      ...chatImages.map((i) => ({ ...i, isPersisted: true })),
      ...deduped.map((i) => ({ ...i, isPersisted: false })),
    ];
  }, [chatImages, draftImages, persistedUrlSet]);

  const handleThumbnailClick = useCallback(
    (image, event) => {
      const id = image.id;
      const mention = mentionFor(image);
      const esc = (m) => m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      // Modifier key → multi-select (Alt on PC, Cmd on Mac)
      if (event.altKey || event.metaKey) {
        setMultiSelectOrder((prev) => {
          if (prev.includes(id)) return prev.filter((x) => x !== id);
          const missing = [...activeImageIds].filter((aid) => !prev.includes(aid) && aid !== id);
          return [...prev, ...missing, id];
        });
        setActiveImageIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) {
            next.delete(id);
            // Only remove the mention if no other image from the same product is still active
            const otherFromSameProduct = image.productId && combinedImages.some(
              (img) => img.productId === image.productId && img.id !== id && next.has(img.id)
            );
            if (!otherFromSameProduct) {
              setValue((v) => v.replace(new RegExp(`\\s*${esc(mention)}\\s*`, "g"), " ").trim());
            }
          } else {
            next.add(id);
            if (!value.includes(mention)) {
              const cur = inputRef.current?.selectionStart ?? value.length;
              const before = value.slice(0, cur);
              const after = value.slice(cur);
              const sp = before.length > 0 && !before.endsWith(" ") ? " " : "";
              setValue(`${before}${sp}${mention} ${after}`);
              pendingCursorRef.current = cur + sp.length + mention.length + 1;
            }
          }
          return next;
        });
        return;
      }

      // Normal click → single-select (replace, not accumulate)
      setActiveImageIds((prev) => {
        const wasOnlyActive = prev.size === 1 && prev.has(id);

        if (wasOnlyActive) {
          setMultiSelectOrder([]);
          setValue((v) => v.replace(new RegExp(`\\s*${esc(mention)}\\s*`, "g"), " ").trim());
          return new Set();
        }

        // Remove all existing mentions, then insert the new one
        setValue((v) => {
          let updated = v;
          for (const activeId of prev) {
            const img = combinedImages.find((i) => i.id === activeId);
            if (img) {
              const m = mentionFor(img);
              updated = updated.replace(new RegExp(`\\s*${esc(m)}\\s*`, "g"), " ");
            }
          }
          updated = updated.trim();
          if (!updated.includes(mention)) {
            const sp = updated.length > 0 ? " " : "";
            updated = `${updated}${sp}${mention}`;
            pendingCursorRef.current = updated.length + 1;
            return `${updated} `;
          }
          return updated;
        });
        setMultiSelectOrder([id]);
        return new Set([id]);
      });
    },
    [value, setValue, inputRef, pendingCursorRef, combinedImages, activeImageIds]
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
    [draftImages, setValue, setDraftImages]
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
