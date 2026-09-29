"use client";

import { useState } from "react";
import {
  MagnifyingGlassIcon,
  DocumentIcon,
  FunnelIcon,
  CheckIcon,
  PhotoIcon,
  VideoCameraIcon,
} from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import usePlatformModKey from "@/hooks/usePlatformModKey";

export default function AssetPickerView({
  search,
  setSearch,
  assetTab,
  setAssetTab,
  filteredAssets,
  highlightedIndex,
  selectedIds,
  selectedCount,
  handleSelect,
  handleConfirm,
  ASSET_TABS,
  searchRef,
  itemRefs,
  onClose,
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const activeTab = ASSET_TABS.find((t) => t.key === assetTab) || ASSET_TABS[0];
  const isFiltered = assetTab !== "all";
  const modKey = usePlatformModKey();

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center">
      <div className="absolute inset-0 bg-coal/20 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-5xl mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">Select a Creative</h3>
        </div>
        <div className="mx-4 mb-4 bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
          <div className="border-b border-silver/30 p-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex flex-1 items-center gap-3 min-w-0">
                <div className="relative flex-1 max-w-[240px]">
                  <MagnifyingGlassIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search..."
                    className="w-full pl-9 pr-3 py-1.5 bg-paper border border-silver/50 rounded-lg text-sm text-ink placeholder:text-slate outline-none focus:border-slate transition-colors"
                  />
                </div>
                <p className="text-[11px] text-slate truncate">
                  Hold {modKey} to select multiple
                </p>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFilterOpen((o) => !o)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
                    isFiltered || filterOpen
                      ? "bg-paper text-ink border-slate shadow-sm"
                      : "bg-paper text-slate border-silver/50 hover:text-ink hover:border-slate"
                  }`}
                >
                  <FunnelIcon className="w-4 h-4" />
                  {isFiltered ? activeTab.label : "Filter"}
                </button>
                {filterOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setFilterOpen(false)} />
                    <div className="absolute right-0 mt-1 z-20 w-40 bg-paper border border-silver/40 rounded-lg shadow-lg py-1">
                      {ASSET_TABS.map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => {
                            setAssetTab(tab.key);
                            setFilterOpen(false);
                          }}
                          className={`flex items-center justify-between w-full px-3 py-1.5 text-sm text-left transition-colors ${
                            assetTab === tab.key ? "text-ink font-medium" : "text-slate hover:text-ink hover:bg-silver/30"
                          }`}
                        >
                          {tab.label}
                          {assetTab === tab.key && <CheckIcon className="w-4 h-4 text-plum" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="p-4 max-h-[60vh] overflow-y-auto overscroll-y-contain">
            {filteredAssets.length === 0 ? (
              <p className="text-sm text-slate text-center py-8">
                {search ? "No matches found" : "No creatives available"}
              </p>
            ) : (
              <div className="grid grid-cols-5 gap-4">
                {filteredAssets.map((asset, index) => {
                  const isImage = asset.type === "image" || (!asset.type && asset.url);
                  const isVideo = asset.type === "video";
                  const isHighlighted = index === highlightedIndex;
                  const isSelected = selectedIds?.has(asset.id);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      ref={(el) => {
                        itemRefs.current[index] = el;
                      }}
                      onClick={(e) =>
                        handleSelect(
                          {
                            id: asset.id,
                            label: asset.name || asset.file_name,
                            type: "asset",
                            url: asset.url,
                            // Not the mention kind (`type` above) — the media
                            // kind, so the composer row renders a <video>
                            // rather than a broken <img>.
                            isVideo,
                          },
                          e.metaKey || e.altKey || e.ctrlKey
                        )
                      }
                      className={`group relative rounded-lg overflow-hidden transition-all border ${
                        isSelected
                          ? "border-plum ring-2 ring-plum/40 shadow-md"
                          : isHighlighted
                          ? "border-plum ring-2 ring-plum/30 shadow-md"
                          : "border-silver/50 hover:border-slate hover:shadow-sm"
                      }`}
                    >
                      {isSelected && (
                        <span className="absolute top-2 right-2 z-10 flex items-center justify-center w-5 h-5 rounded-full bg-plum text-paper shadow">
                          <CheckIcon className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <span className="absolute top-2 left-2 z-10 flex items-center justify-center w-6 h-6 rounded-full bg-coal/80 text-cream backdrop-blur-sm">
                        {isVideo ? (
                          <VideoCameraIcon className="w-3.5 h-3.5" />
                        ) : (
                          <PhotoIcon className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <div className="relative aspect-square bg-silver/50 flex items-center justify-center overflow-hidden">
                        {isImage && asset.url ? (
                          <img
                            src={asset.url}
                            alt={asset.name || asset.file_name}
                            className="w-full h-full object-contain"
                          />
                        ) : isVideo && asset.url ? (
                          <>
                            <video
                              src={asset.url}
                              preload="metadata"
                              muted
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center">
                              <span className="flex items-center justify-center w-10 h-10 rounded-full bg-coal/70 text-cream backdrop-blur-sm">
                                <PlayIcon className="w-5 h-5 translate-x-0.5" />
                              </span>
                            </span>
                          </>
                        ) : (
                          <DocumentIcon className="w-12 h-12 text-slate" />
                        )}
                      </div>
                      <div className="p-2 border-t border-silver/50">
                        <p className="text-xs text-ink truncate group-hover:text-plum transition-colors">
                          {asset.name || asset.file_name}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="border-t border-silver/30 px-4 py-2.5 flex items-center justify-end gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium text-slate hover:text-ink transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={selectedCount === 0}
                className="px-4 py-1.5 text-xs font-medium rounded-lg bg-plum text-paper hover:bg-plum/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Add{selectedCount > 0 ? ` ${selectedCount}` : ""}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
