"use client";

import { useState, useMemo } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { MagnifyingGlassIcon, PhotoIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui";
import { useAssets } from "@/hooks/brand";

/**
 * Lightweight asset picker for the creative editor. Pulls from the same
 * library shown in the sidebar Assets panel, filtered to images (videos
 * preview poorly in the placement preview anyway — separate flow if/when
 * we add video support).
 *
 * Selecting an asset closes the modal and calls onSelect with the asset id.
 */
export default function AssetPickerModal({ isOpen, onClose, onSelect, selectedId }) {
  const { rawAssets, isLoading } = useAssets();
  const [query, setQuery] = useState("");

  const imageAssets = useMemo(() => {
    const list = (rawAssets || []).filter((a) => {
      const mime = a.mime_type || "";
      return a.url && !mime.startsWith("video/");
    });
    if (!query.trim()) return list;
    const q = query.trim().toLowerCase();
    return list.filter((a) => (a.file_name || "").toLowerCase().includes(q));
  }, [rawAssets, query]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Choose an asset"
      maxWidth="max-w-3xl"
      showCloseButton
    >
      {/* Search */}
      <div className="relative mb-4">
        <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate/55" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search assets…"
          className="w-full text-[13px] pl-9 pr-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
      </div>

      {/* Grid */}
      <div className="max-h-[60vh] overflow-y-auto -mx-2 px-2">
        {isLoading ? (
          <p className="text-[12px] text-slate/60 py-8 text-center">Loading assets…</p>
        ) : imageAssets.length === 0 ? (
          <div className="py-12 text-center">
            <PhotoIcon className="w-10 h-10 mx-auto text-slate/30 mb-2" />
            <p className="text-[13px] text-ink mb-1">
              {query ? "No assets match that search" : "No assets yet"}
            </p>
            <p className="text-[12px] text-slate/60">
              {query ? "Try a different name." : "Upload images in the Assets panel to use them here."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
            {imageAssets.map((asset) => {
              const isSelected = asset.id === selectedId;
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onSelect(asset.id)}
                  className={`group relative aspect-square rounded-md overflow-hidden border-2 transition-colors ${
                    isSelected
                      ? "border-plum"
                      : "border-transparent hover:border-slate/40"
                  }`}
                  title={asset.file_name}
                >
                  <img src={asset.url} alt="" className="w-full h-full object-cover" />
                  {isSelected && (
                    <div className="absolute top-1 right-1 bg-white rounded-full">
                      <CheckCircleIcon className="w-5 h-5 text-plum" />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
