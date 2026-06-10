"use client";

import { useEffect } from "react";

const COLS = 5;

export function useAssetGridKeyboard({
  isOpen,
  triggerType,
  filteredAssets,
  highlightedIndex,
  setHighlightedIndex,
  handleSelect,
  itemRefs,
}) {
  useEffect(() => {
    if (!isOpen || triggerType !== "asset" || filteredAssets.length === 0) return;
    const onKeyDown = (e) => {
      if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(e.key)) {
        e.preventDefault();
      }
      if (e.key === "ArrowDown") {
        setHighlightedIndex((i) => (i < 0 ? 0 : Math.min(i + COLS, filteredAssets.length - 1)));
      } else if (e.key === "ArrowUp") {
        setHighlightedIndex((i) => Math.max(i - COLS, 0));
      } else if (e.key === "ArrowRight") {
        setHighlightedIndex((i) => (i < 0 ? 0 : Math.min(i + 1, filteredAssets.length - 1)));
      } else if (e.key === "ArrowLeft") {
        setHighlightedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter") {
        const asset = filteredAssets[highlightedIndex];
        if (asset) {
          handleSelect(
            {
              id: asset.id,
              label: asset.name || asset.file_name,
              type: "asset",
              url: asset.url,
            },
            e.shiftKey
          );
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, triggerType, filteredAssets, highlightedIndex, handleSelect, setHighlightedIndex]);

  useEffect(() => {
    if (!isOpen || triggerType !== "asset" || itemRefs.current[highlightedIndex] == null) return;
    itemRefs.current[highlightedIndex]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [isOpen, triggerType, highlightedIndex, itemRefs]);
}
