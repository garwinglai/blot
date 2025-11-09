import AssetsSearchBar from "./AssetsSearchBar";
import AssetFilterTabs from "./AssetFilterTabs";
import AssetCard from "./AssetCard";
import EmptyAssetsState from "./EmptyAssetsState";

export default function AssetsGrid({
  assets,
  activeTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  onAssetClick,
  onDeleteAsset,
}) {
  return (
    <div className="max-w-5xl">
      <div className="mb-4">
        <h2 className="text-xl font-light text-bg-dark">Your assets</h2>
      </div>
      <div className="rounded-xl border-2 border-neutral-dark/30 p-6">
        {/* Search and Filter */}
        <div className="mb-6">
          <AssetsSearchBar
            value={searchQuery}
            onChange={onSearchChange}
          />
          <AssetFilterTabs
            activeTab={activeTab}
            onTabChange={onTabChange}
          />
        </div>

        {/* Assets Display */}
        {assets.length === 0 ? (
          <EmptyAssetsState />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
            {assets.map((asset) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                onClick={() => onAssetClick?.(asset)}
                onDelete={onDeleteAsset}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
