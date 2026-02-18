"use client";

import { useMentionSearchModal } from "./useMentionSearchModal";
import LayoutPickerView from "./LayoutPickerView";
import AssetPickerView from "./AssetPickerView";
import ListPickerView from "./ListPickerView";

/**
 * Modal for searching and selecting mentions (@assets, /integrations)
 */
export default function MentionSearchModal({
  isOpen,
  onClose,
  onSelect,
  triggerType,
  assets = [],
  integrations = [],
}) {
  const state = useMentionSearchModal({
    isOpen,
    triggerType,
    assets,
    integrations,
    onSelect,
    onClose,
  });

  if (!isOpen) return null;

  if (triggerType === "layout") {
    return (
      <LayoutPickerView
        search={state.search}
        setSearch={state.setSearch}
        layoutAspectTab={state.layoutAspectTab}
        setLayoutAspectTab={state.setLayoutAspectTab}
        filteredLayouts={state.filteredLayouts}
        handleSelect={state.handleSelect}
        LAYOUT_ASPECT_TABS={state.LAYOUT_ASPECT_TABS}
        searchRef={state.searchRef}
        onClose={onClose}
        highlightedLayoutIndex={state.highlightedLayoutIndex}
        onHighlightLayoutIndex={state.setHighlightedLayoutIndex}
        layoutItemRefs={state.layoutItemRefs}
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
