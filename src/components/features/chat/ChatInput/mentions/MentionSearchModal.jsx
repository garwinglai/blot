"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { MagnifyingGlassIcon, DocumentIcon } from "@heroicons/react/24/outline";
import { getAllOptions } from "../utils/filterOptions";

const ASSET_TABS = [
  { key: "all", label: "All" },
  { key: "image", label: "Images" },
  { key: "document", label: "Docs" },
];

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
  const [search, setSearch] = useState("");
  const [assetTab, setAssetTab] = useState("all");
  const searchRef = useRef(null);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setSearch("");
      setAssetTab("all");
    } else {
      setTimeout(() => searchRef.current?.focus(), 100);
    }
  }, [isOpen]);

  // Filter assets by tab and search
  const filteredAssets = useMemo(() => {
    let filtered = assets || [];

    // Filter by type tab
    if (assetTab !== "all") {
      filtered = filtered.filter(a => a.type === assetTab);
    }

    // Filter by search
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(a =>
        (a.name || a.file_name)?.toLowerCase().includes(q)
      );
    }

    return filtered;
  }, [assets, assetTab, search]);

  if (!isOpen) return null;

  const handleSelect = (option) => {
    onSelect(option);
    onClose();
  };

  // Asset picker view
  if (triggerType === "asset") {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />

        <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-lg mx-4 overflow-hidden">
          {/* Title */}
          <div className="px-6 pt-6 pb-4">
            <h3 className="text-lg font-medium text-ink text-center">Select an Asset</h3>
          </div>

          {/* Content tile */}
          <div className="mx-4 mb-4 bg-silver/20 rounded-xl border border-silver/30 overflow-hidden">
            {/* Header with tabs */}
            <div className="border-b border-silver/30 p-3">
              <div className="flex items-center justify-between gap-4">
                {/* Filter tabs */}
                <div className="flex gap-1 bg-silver/50 rounded-lg p-1">
                  {ASSET_TABS.map(tab => (
                    <button
                      key={tab.key}
                      onClick={() => setAssetTab(tab.key)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                        assetTab === tab.key
                          ? "bg-paper text-ink shadow-sm"
                          : "text-slate hover:text-ink"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Search */}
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

            {/* Asset grid - shows ~1.5 rows, scrollable */}
            <div className="p-3 max-h-[220px] overflow-y-auto">
            {filteredAssets.length === 0 ? (
              <p className="text-sm text-slate/60 text-center py-8">
                {search ? "No matches found" : "No assets available"}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {filteredAssets.map(asset => {
                  const isImage = asset.type === "image";
                  return (
                    <button
                      key={asset.id}
                      onClick={() => handleSelect({
                        id: asset.id,
                        label: asset.name || asset.file_name,
                        type: "asset",
                        url: asset.url,
                      })}
                      className="group bg-silver/30 border border-silver/50 rounded-lg overflow-hidden hover:border-slate hover:shadow-sm transition-all"
                    >
                      {/* Preview */}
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
                      {/* Name */}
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

  // Simple list view for integrations
  const data = { assets, integrations };
  const allOptions = getAllOptions(triggerType, data);
  const filteredOptions = search
    ? allOptions.filter(o => o.label.toLowerCase().includes(search.toLowerCase()))
    : allOptions;

  const triggerChar = triggerType === "aspect" ? "#" : "/";
  const title = triggerType === "aspect" ? "Select aspect ratio" : "Select integration";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/20 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-paper rounded-2xl shadow-xl border border-silver/30 w-full max-w-md mx-4 overflow-hidden">
        <div className="px-6 pt-6 pb-4">
          <h3 className="text-lg font-medium text-ink text-center">{title}</h3>
        </div>

        <div className="border-t border-silver/30" />

        <div className="px-6 py-4">
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${triggerType}s...`}
            className="w-full bg-silver/20 rounded-lg px-4 py-2 text-sm text-ink placeholder:text-slate/40 focus:outline-none focus:ring-2 focus:ring-plum/50"
          />
        </div>

        <div className="px-6 pb-6 max-h-64 overflow-y-auto">
          {filteredOptions.length === 0 ? (
            <p className="text-sm text-slate/60 text-center py-4">
              {search ? "No matches found" : `No ${triggerType}s available`}
            </p>
          ) : (
            <div className="space-y-1">
              {filteredOptions.map((option) => (
                <button
                  key={option.id}
                  onClick={() => handleSelect(option)}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-silver/30 transition-colors"
                >
                  <span className="text-ink">{triggerChar}</span>
                  <span className="text-ink">{option.label}</span>
                  {option.meta && (
                    <span className="text-xs text-slate/60 ml-2">{option.meta}</span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
