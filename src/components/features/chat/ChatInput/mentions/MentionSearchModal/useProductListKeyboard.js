"use client";

import { useEffect } from "react";

export function useProductListKeyboard({
  isOpen,
  triggerType,
  filteredProducts,
  highlightedIndex,
  setHighlightedIndex,
  handleSelect,
  itemRefs,
}) {
  useEffect(() => {
    if (!isOpen || triggerType !== "product" || filteredProducts.length === 0) return;
    const onKeyDown = (e) => {
      if (["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === "ArrowDown") {
        setHighlightedIndex((i) => Math.min(i + 1, filteredProducts.length - 1));
      } else if (e.key === "ArrowUp") {
        setHighlightedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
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
            e.metaKey || e.altKey || e.ctrlKey
          );
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, triggerType, filteredProducts, highlightedIndex, handleSelect, setHighlightedIndex]);

  useEffect(() => {
    if (!isOpen || triggerType !== "product" || !itemRefs.current[highlightedIndex]) return;
    itemRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isOpen, triggerType, highlightedIndex, itemRefs]);
}
