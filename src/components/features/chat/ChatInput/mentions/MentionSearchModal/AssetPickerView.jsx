"use client";

import { MagnifyingGlassIcon, DocumentIcon } from "@heroicons/react/24/outline";

export default function AssetPickerView({
  search,
  setSearch,
  assetTab,
  setAssetTab,
  assetSource,
  setAssetSource,
  filteredAssets,
  highlightedIndex,
  handleSelect,
  ASSET_TABS,
  ASSET_SOURCE_TABS,
  hasWorkspaceImages,
  searchRef,
  itemRefs,
  onClose,
}) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-lg mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">Select an Asset</h3>
          {hasWorkspaceImages && (
            <div className="flex justify-center gap-1 mt-3">
              {ASSET_SOURCE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAssetSource(tab.key)}
                  className={`px-4 py-1.5 text-xs font-medium rounded-full transition-colors ${
                    assetSource === tab.key ? "bg-plum text-paper" : "bg-silver/30 text-slate hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mx-4 mb-4 bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
          <div className="border-b border-silver/30 p-3">
            <div className="flex items-center justify-between gap-4">
              {assetSource !== "workspace" && (
                <div className="flex gap-1 bg-silver/50 rounded-lg p-1">
                  {ASSET_TABS.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setAssetTab(tab.key)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                        assetTab === tab.key ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="relative flex-1 max-w-[180px]">
                <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate" />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full pl-8 pr-3 py-1.5 bg-paper border border-silver/50 rounded-lg text-xs text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
                />
              </div>
            </div>
          </div>
          <div className="p-3 max-h-[220px] overflow-y-auto">
            {filteredAssets.length === 0 ? (
              <p className="text-sm text-slate/60 text-center py-8">
                {search ? "No matches found" : "No assets available"}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {filteredAssets.map((asset, index) => {
                  const isImage = asset.type === "image";
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      ref={(el) => {
                        itemRefs.current[index] = el;
                      }}
                      onClick={() =>
                        handleSelect({
                          id: asset.id,
                          label: asset.name || asset.file_name,
                          type: "asset",
                          url: asset.url,
                        })
                      }
                      className={`group rounded-lg overflow-hidden transition-all border ${
                        isHighlighted
                          ? "border-plum ring-2 ring-plum/30 shadow-md"
                          : "border-silver/50 hover:border-slate hover:shadow-sm"
                      }`}
                    >
                      <div className="aspect-square bg-silver/50 flex items-center justify-center overflow-hidden">
                        {isImage && asset.url ? (
                          <img
                            src={asset.url}
                            alt={asset.name || asset.file_name}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <DocumentIcon className="w-8 h-8 text-slate" />
                        )}
                      </div>
                      <div className="p-1.5 border-t border-silver/50">
                        <p className="text-[10px] text-ink truncate group-hover:text-plum transition-colors">
                          {asset.name || asset.file_name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
