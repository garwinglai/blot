"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ASSET_TABS } from "./constants";
import { useAssetGridKeyboard } from "./useAssetGridKeyboard";
import { useProductListKeyboard } from "./useProductListKeyboard";

export function useMentionSearchModal({ isOpen, triggerType, assets, products, onSelect, onClose }) {
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const searchRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
      setSelectedIds(new Set());
    } else {
      setHighlightedIndex(0);
      setSelectedIds(new Set());
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen]);

  // Filter products for product picker
  const filteredProducts = useMemo(() => {
    let filtered = products || [];
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((p) => p.title?.toLowerCase().includes(q));
    }
    return filtered;
  }, [products, search]);

  // Filter assets for asset picker
  const filteredAssets = useMemo(() => {
    let filtered = assets || [];
    if (assetTab !== "all") {
      const category = assetTab;
      if (category === "video") {
        filtered = filtered.filter((a) => a.type === "video");
      } else if (category === "image") {
        filtered = filtered.filter((a) => a.type === "image" || (!a.type && a.url));
      } else if (category === "logo") {
        filtered = filtered.filter((a) => a.is_logo || a.isLogo || a.asset_category === "logo" || a.assetCategory === "logo");
      } else if (category === "product") {
        filtered = filtered.filter((a) => a.asset_category === "product" || a.assetCategory === "product");
      } else if (category === "lifestyle") {
        filtered = filtered.filter((a) => a.asset_category === "lifestyle" || a.assetCategory === "lifestyle");
      } else if (category === "general") {
        filtered = filtered.filter((a) => {
          const cat = a.asset_category ?? a.assetCategory;
          return cat === "general" || !cat || (cat !== "logo" && cat !== "product" && cat !== "lifestyle");
        });
      }
    }
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((a) =>
        (a.name || a.file_name)?.toLowerCase().includes(q)
      );
    }
    return filtered;
  }, [assets, assetTab, search]);

  useEffect(() => {
    if (triggerType === "asset") {
      setHighlightedIndex((i) => Math.min(i, Math.max(0, filteredAssets.length - 1)));
    }
  }, [triggerType, filteredAssets.length]);

  useEffect(() => {
    if (triggerType === "product") {
      setHighlightedIndex((i) => Math.min(i, Math.max(0, filteredProducts.length - 1)));
    }
  }, [triggerType, filteredProducts.length]);

  const handleSelect = useCallback(
    (option, keepOpen = false) => {
      if (keepOpen) {
        // Toggle: cmd/alt-clicking an already-picked item deselects it.
        const isSelected = selectedIds.has(option.id);
        onSelect(option, keepOpen, isSelected);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (isSelected) next.delete(option.id);
          else next.add(option.id);
          return next;
        });
      } else {
        onSelect(option, keepOpen, false);
        onClose();
      }
    },
    [onSelect, onClose, selectedIds]
  );

  useAssetGridKeyboard({
    isOpen,
    triggerType,
    filteredAssets,
    highlightedIndex,
    setHighlightedIndex,
    handleSelect,
    itemRefs,
  });

  useProductListKeyboard({
    isOpen,
    triggerType,
    filteredProducts,
    highlightedIndex,
    setHighlightedIndex,
    handleSelect,
    itemRefs,
  });

  return {
    search,
    setSearch,
    assetTab,
    setAssetTab,
    highlightedIndex,
    selectedIds,
    searchRef,
    itemRefs,
    filteredAssets,
    filteredProducts,
    handleSelect,
    ASSET_TABS,
  };
}
