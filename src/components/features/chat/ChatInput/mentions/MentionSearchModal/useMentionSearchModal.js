"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ASSET_TABS } from "./constants";
import { useAssetGridKeyboard } from "./useAssetGridKeyboard";
import { useProductListKeyboard } from "./useProductListKeyboard";
import { PRODUCT_ASSET_CATEGORIES } from "@/lib/brand/productAssets";

export function useMentionSearchModal({ isOpen, triggerType, assets, products, onCommit, onClose }) {
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  // Staged picks (id → option). Nothing reaches the chat until the user confirms
  // with Enter or the Add button — clicking away cancels and commits nothing.
  const [selected, setSelected] = useState(() => new Map());
  const searchRef = useRef(null);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
      setSelected(new Map());
    } else {
      setHighlightedIndex(-1);
      setSelected(new Map());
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
        // A screenshot is a software business's product shot, so it belongs on this
        // tab rather than in General — same list buildBrandKit's flag is set from.
        filtered = filtered.filter((a) => PRODUCT_ASSET_CATEGORIES.includes(a.asset_category ?? a.assetCategory));
      } else if (category === "lifestyle") {
        filtered = filtered.filter((a) => a.asset_category === "lifestyle" || a.assetCategory === "lifestyle");
      } else if (category === "people") {
        filtered = filtered.filter((a) => a.asset_category === "people" || a.assetCategory === "people");
      } else if (category === "general") {
        filtered = filtered.filter((a) => {
          const cat = a.asset_category ?? a.assetCategory;
          // ⚠️ Every NAMED category must appear in this exclusion, or it shows up
          // under General as well as its own tab.
          return cat === "general" || !cat
            || (cat !== "logo" && !PRODUCT_ASSET_CATEGORIES.includes(cat) && cat !== "lifestyle" && cat !== "people");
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

  // A plain click with nothing staged is the fast path: commit that one item and
  // close. Cmd/Alt-click — or any click once a staging session is underway —
  // toggles the item in the staged set without committing.
  const handleSelect = useCallback(
    (option, multi = false) => {
      if (multi || selected.size > 0) {
        setSelected((prev) => {
          const next = new Map(prev);
          if (next.has(option.id)) next.delete(option.id);
          else next.set(option.id, option);
          return next;
        });
        return;
      }
      onCommit([option]);
    },
    [onCommit, selected]
  );

  // Confirm the staged set (Enter / Add button). onCommit closes the modal; an
  // empty set just cancels out.
  const handleConfirm = useCallback(() => {
    if (selected.size === 0) {
      onClose();
      return;
    }
    onCommit(Array.from(selected.values()));
  }, [onCommit, onClose, selected]);

  const hasStaged = selected.size > 0;

  useAssetGridKeyboard({
    isOpen,
    triggerType,
    filteredAssets,
    highlightedIndex,
    setHighlightedIndex,
    handleSelect,
    handleConfirm,
    hasStaged,
    onClose,
    itemRefs,
  });

  useProductListKeyboard({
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
  });

  return {
    search,
    setSearch,
    assetTab,
    setAssetTab,
    highlightedIndex,
    selectedIds: selected,
    selectedCount: selected.size,
    searchRef,
    itemRefs,
    filteredAssets,
    filteredProducts,
    handleSelect,
    handleConfirm,
    ASSET_TABS,
  };
}
