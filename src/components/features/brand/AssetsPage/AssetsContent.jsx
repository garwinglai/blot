"use client";

import { AssetGrid } from "./AssetGrid";

export function AssetsContent({
  isLoading,
  assets,
  searchQuery,
  onClearSearch,
  onRename,
  onDelete,
  onOpen,
}) {
  const hasAssets = assets.length > 0;
  const showEmptyState = !isLoading && !hasAssets && !searchQuery;
  const showNoResults = !isLoading && !hasAssets && searchQuery;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-2 border-silver border-t-plum rounded-full animate-spin" />
      </div>
    );
  }

  if (showEmptyState) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-slate">No assets yet</p>
        <p className="text-sm text-slate/60 mt-1">
          Upload your first asset to get started
        </p>
      </div>
    );
  }

  if (showNoResults) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-slate">No assets match your search</p>
        <button
          onClick={onClearSearch}
          className="text-sm text-plum hover:text-plum/80 mt-2 transition-colors"
        >
          Clear search
        </button>
      </div>
    );
  }

  return (
    <AssetGrid
      assets={assets}
      onRename={onRename}
      onDelete={onDelete}
      onOpen={onOpen}
    />
  );
}
