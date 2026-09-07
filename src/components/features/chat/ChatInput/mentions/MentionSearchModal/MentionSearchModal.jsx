"use client";

import { ModalPortal } from "@/components/ui";
import { useMentionSearchModal } from "./useMentionSearchModal";
import AssetPickerView from "./AssetPickerView";
import ProductPickerView from "./ProductPickerView";

/**
 * Modal for searching and selecting mentions (@products, #creatives).
 * The trigger key stays "asset" — that is the mention kind the parser and the
 * server speak; only the user-facing name is "Creative".
 */
export default function MentionSearchModal({
  isOpen,
  onClose,
  onCommit,
  triggerType,
  assets = [],
  products = [],
}) {
  const state = useMentionSearchModal({
    isOpen,
    triggerType,
    assets,
    products,
    onCommit,
    onClose,
  });

  if (!isOpen) return null;

  if (triggerType === "product") {
    return (
      <ModalPortal>
      <ProductPickerView
        search={state.search}
        setSearch={state.setSearch}
        filteredProducts={state.filteredProducts}
        highlightedIndex={state.highlightedIndex}
        selectedIds={state.selectedIds}
        selectedCount={state.selectedCount}
        handleSelect={state.handleSelect}
        handleConfirm={state.handleConfirm}
        searchRef={state.searchRef}
        itemRefs={state.itemRefs}
        onClose={onClose}
      />
      </ModalPortal>
    );
  }

  if (triggerType === "asset") {
    return (
      <ModalPortal>
      <AssetPickerView
        search={state.search}
        setSearch={state.setSearch}
        assetTab={state.assetTab}
        setAssetTab={state.setAssetTab}
        filteredAssets={state.filteredAssets}
        highlightedIndex={state.highlightedIndex}
        selectedIds={state.selectedIds}
        selectedCount={state.selectedCount}
        handleSelect={state.handleSelect}
        handleConfirm={state.handleConfirm}
        ASSET_TABS={state.ASSET_TABS}
        searchRef={state.searchRef}
        itemRefs={state.itemRefs}
        onClose={onClose}
      />
      </ModalPortal>
    );
  }

  return null;
}
