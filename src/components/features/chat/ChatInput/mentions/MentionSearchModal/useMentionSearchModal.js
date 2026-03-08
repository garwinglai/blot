"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { getAllOptions } from "../../utils/filterOptions";
import { ASSET_TABS, ASSET_SOURCE_TABS, LAYOUT_ASPECT_TABS } from "./constants";
import { useAssetGridKeyboard } from "./useAssetGridKeyboard";
import { useLayoutPickerKeyboard } from "./useLayoutPickerKeyboard";

export function useMentionSearchModal({ isOpen, triggerType, assets, integrations, workspaceImages, onSelect, onClose }) {
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const [assetSource, setAssetSource] = useState("all");
  const [layoutAspectTab, setLayoutAspectTab] = useState("1:1");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [highlightedLayoutIndex, setHighlightedLayoutIndex] = useState(0);
  const searchRef = useRef(null);
  const itemRefs = useRef([]);
  const layoutItemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
      setAssetSource("all");
      setLayoutAspectTab("1:1");
      setHighlightedLayoutIndex(0);
    } else {
      setHighlightedIndex(0);
      setHighlightedLayoutIndex(0);
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && triggerType === "layout") {
      setHighlightedLayoutIndex(0);
    }
  }, [isOpen, triggerType, layoutAspectTab]);

  const layoutOptions = useMemo(() => getAllOptions("layout", {}), []);
  const filteredLayouts = useMemo(() => {
    let filtered = layoutOptions.filter((l) => l.aspectRatio === layoutAspectTab);
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter((l) => l.label?.toLowerCase().includes(q));
    }
    return filtered;
  }, [layoutOptions, layoutAspectTab, search]);

  // Build workspace image entries deduped against brand assets
  const workspaceAssets = useMemo(() => {
    const brandIds = new Set((assets || []).map((a) => a.id));
    return (workspaceImages || [])
      .filter((w) => !brandIds.has(w.id))
      .map((w) => ({ ...w, _source: "workspace", type: "image" }));
  }, [assets, workspaceImages]);

  const filteredAssets = useMemo(() => {
    if (assetSource === "workspace") {
      let filtered = workspaceAssets;
      if (search) {
        const q = search.toLowerCase();
        filtered = filtered.filter((a) => (a.name || a.file_name)?.toLowerCase().includes(q));
      }
      return filtered;
    }
    // "all" source: show brand assets (with category tabs)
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
  }, [assets, workspaceAssets, assetSource, assetTab, search]);

  useEffect(() => {
    if (triggerType === "asset") {
      setHighlightedIndex((i) => Math.min(i, Math.max(0, filteredAssets.length - 1)));
    }
  }, [triggerType, filteredAssets.length]);

  useEffect(() => {
    if (triggerType === "layout") {
      setHighlightedLayoutIndex((i) => Math.min(i, Math.max(0, filteredLayouts.length - 1)));
    }
  }, [triggerType, filteredLayouts.length]);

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

  useLayoutPickerKeyboard({
    isOpen,
    triggerType,
    filteredLayouts,
    highlightedLayoutIndex,
    setHighlightedLayoutIndex,
    layoutAspectTab,
    setLayoutAspectTab,
    handleSelect,
    layoutItemRefs,
    LAYOUT_ASPECT_TABS,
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
    assetSource,
    setAssetSource,
    ASSET_SOURCE_TABS,
    layoutAspectTab,
    setLayoutAspectTab,
    highlightedIndex,
    highlightedLayoutIndex,
    setHighlightedLayoutIndex,
    searchRef,
    itemRefs,
    layoutItemRefs,
    filteredLayouts,
    filteredAssets,
    filteredOptions,
    handleSelect,
    ASSET_TABS,
    LAYOUT_ASPECT_TABS,
  };
}
