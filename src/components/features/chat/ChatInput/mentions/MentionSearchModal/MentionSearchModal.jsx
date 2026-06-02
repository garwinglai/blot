"use client";

import { useMentionSearchModal } from "./useMentionSearchModal";
import AssetPickerView from "./AssetPickerView";
import ProductPickerView from "./ProductPickerView";

/**
 * Modal for searching and selecting mentions (@products, #assets)
 */
export default function MentionSearchModal({
  isOpen,
  onClose,
  onSelect,
  triggerType,
  assets = [],
  products = [],
}) {
  const state = useMentionSearchModal({
    isOpen,
    triggerType,
    assets,
    products,
    onSelect,
    onClose,
  });

  if (!isOpen) return null;

  if (triggerType === "product") {
    return (
      <ProductPickerView
        search={state.search}
        setSearch={state.setSearch}
        filteredProducts={state.filteredProducts}
        highlightedIndex={state.highlightedIndex}
        selectedIds={state.selectedIds}
        handleSelect={state.handleSelect}
        searchRef={state.searchRef}
        itemRefs={state.itemRefs}
        onClose={onClose}
      />
    );
  }

  if (triggerType === "asset") {
    return (
      <AssetPickerView
        search={state.search}
        setSearch={state.setSearch}
        assetTab={state.assetTab}
        setAssetTab={state.setAssetTab}
        filteredAssets={state.filteredAssets}
        highlightedIndex={state.highlightedIndex}
        selectedIds={state.selectedIds}
        handleSelect={state.handleSelect}
        ASSET_TABS={state.ASSET_TABS}
        searchRef={state.searchRef}
        itemRefs={state.itemRefs}
        onClose={onClose}
      />
    );
  }

  return null;
}
