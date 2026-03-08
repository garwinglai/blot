"use client";

import { useMentionSearchModal } from "./useMentionSearchModal";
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
  workspaceImages = [],
}) {
  const state = useMentionSearchModal({
    isOpen,
    triggerType,
    assets,
    integrations,
    workspaceImages,
    onSelect,
    onClose,
  });

  if (!isOpen) return null;

  if (triggerType === "asset") {
    return (
      <AssetPickerView
        search={state.search}
        setSearch={state.setSearch}
        assetTab={state.assetTab}
        setAssetTab={state.setAssetTab}
        assetSource={state.assetSource}
        setAssetSource={state.setAssetSource}
        filteredAssets={state.filteredAssets}
        highlightedIndex={state.highlightedIndex}
        handleSelect={state.handleSelect}
        ASSET_TABS={state.ASSET_TABS}
        ASSET_SOURCE_TABS={state.ASSET_SOURCE_TABS}
        hasWorkspaceImages={workspaceImages.length > 0}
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
