"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { getAllOptions } from "../../utils/filterOptions";
import { ASSET_TABS, LAYOUT_ASPECT_TABS } from "./constants";
import { useAssetGridKeyboard } from "./useAssetGridKeyboard";

export function useMentionSearchModal({ isOpen, triggerType, assets, integrations, onSelect, onClose }) {
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const [layoutAspectTab, setLayoutAspectTab] = useState("1:1");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
      setLayoutAspectTab("1:1");
    } else {
      setHighlightedIndex(0);
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen]);

  const layoutOptions = useMemo(() => getAllOptions("layout", {}), []);
  const filteredLayouts = useMemo(() => {
    let filtered = layoutOptions.filter((l) => l.aspectRatio === layoutAspectTab);
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((l) => l.label?.toLowerCase().includes(q));
    }
    return filtered;
  }, [layoutOptions, layoutAspectTab, search]);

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

  const data = { assets, integrations };
  const allOptions = getAllOptions(triggerType, data);
  const filteredOptions = search
    ? allOptions.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
    : allOptions;

  return {
    search,
    setSearch,
    assetTab,
    setAssetTab,
    layoutAspectTab,
    setLayoutAspectTab,
    highlightedIndex,
    searchRef,
    itemRefs,
    filteredLayouts,
    filteredAssets,
    filteredOptions,
    handleSelect,
    ASSET_TABS,
    LAYOUT_ASPECT_TABS,
  };
}
