"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { getAllOptions } from "../../utils/filterOptions";
import { ASSET_TABS } from "./constants";
import { useAssetGridKeyboard } from "./useAssetGridKeyboard";
import { useProductListKeyboard } from "./useProductListKeyboard";

export function useMentionSearchModal({ isOpen, triggerType, assets, integrations, products, onSelect, onClose }) {
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
    } else {
      setHighlightedIndex(0);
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
      if (category === "logo") {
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
    (option) => {
      onSelect(option);
      onClose();
    },
    [onSelect, onClose]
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

  const data = { assets, integrations, products };
  const allOptions = getAllOptions(triggerType, data);
  const filteredOptions = search
    ? allOptions.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
    : allOptions;

  return {
    search,
    setSearch,
    assetTab,
    setAssetTab,
    highlightedIndex,
    searchRef,
    itemRefs,
    filteredAssets,
    filteredProducts,
    filteredOptions,
    handleSelect,
    ASSET_TABS,
  };
}
