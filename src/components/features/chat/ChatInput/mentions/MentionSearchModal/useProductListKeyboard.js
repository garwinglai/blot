"use client";

import { useEffect } from "react";

export function useProductListKeyboard({
  isOpen,
  triggerType,
  filteredProducts,
  highlightedIndex,
  setHighlightedIndex,
  handleSelect,
  handleConfirm,
  hasStaged,
  onClose,
  itemRefs,
}) {
  useEffect(() => {
    if (!isOpen || triggerType !== "product" || filteredProducts.length === 0) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === "ArrowDown") {
        setHighlightedIndex((i) => Math.min(i + 1, filteredProducts.length - 1));
      } else if (e.key === "ArrowUp") {
        setHighlightedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        const multi = e.metaKey || e.altKey;
        // Plain Enter with picks staged confirms the whole set. Cmd/Alt+Enter
        // toggles the highlighted item into the staged set.
        if (hasStaged && !multi) {
          handleConfirm();
          return;
        }
        const product = filteredProducts[highlightedIndex];
        if (product) {
          handleSelect(
            {
              id: product.dbId || product.id,
              label: product.title,
              type: "product",
              url: product.images?.[0]?.url,
              images: product.images || [],
            },
            multi
          );
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, triggerType, filteredProducts, highlightedIndex, handleSelect, handleConfirm, hasStaged, onClose, setHighlightedIndex]);

  useEffect(() => {
    if (!isOpen || triggerType !== "product" || !itemRefs.current[highlightedIndex]) return;
    itemRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isOpen, triggerType, highlightedIndex, itemRefs]);
}
