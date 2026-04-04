"use client";

import { useMentionSearchModal } from "./useMentionSearchModal";
import AssetPickerView from "./AssetPickerView";
import ProductPickerView from "./ProductPickerView";
import ListPickerView from "./ListPickerView";

/**
 * Modal for searching and selecting mentions (@products, #assets, /integrations)
 */
export default function MentionSearchModal({
  isOpen,
  onClose,
  onSelect,
  triggerType,
  assets = [],
  integrations = [],
  products = [],
}) {
  const state = useMentionSearchModal({
    isOpen,
    triggerType,
    assets,
    integrations,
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
        handleSelect={state.handleSelect}
        ASSET_TABS={state.ASSET_TABS}
        searchRef={state.searchRef}
        itemRefs={state.itemRefs}
        onClose={onClose}
      />
    );
  }

  return (
    <ListPickerView
      search={state.search}
      setSearch={state.setSearch}
      filteredOptions={state.filteredOptions}
      handleSelect={state.handleSelect}
      triggerType={triggerType}
      searchRef={state.searchRef}
      onClose={onClose}
    />
  );
}
