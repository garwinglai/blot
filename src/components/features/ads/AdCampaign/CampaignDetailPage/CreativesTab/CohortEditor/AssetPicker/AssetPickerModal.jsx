"use client";

import { useState, useMemo, useRef } from "react";
import { Modal } from "@/components/ui";
import { useAssets } from "@/hooks/brand";
import AssetPickerGrid from "./AssetPickerGrid";

/**
 * Modal asset picker for the cohort editor's Asset row.
 *
 * Features:
 *   - Search by file name
 *   - Category chips: All / Product / Lifestyle / Logo
 *   - Sort: Recent first (default) / Highest resolution
 *   - Inline upload (same path as /api/assets/upload)
 *   - Click an asset → onPick(asset) closes the modal
 */

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "product", label: "Product" },
  { id: "lifestyle", label: "Lifestyle" },
  { id: "logo", label: "Logo" },
  { id: "other", label: "Other" },
];

const SORTS = [
  { id: "recent", label: "Recent" },
  { id: "resolution", label: "Resolution" },
];

export default function AssetPickerModal({
  isOpen,
  onClose,
  onPick,           // (asset) => void
  selectedAssetId = null,
}) {
  const { rawAssets, uploadFile, isUploading } = useAssets();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const fileInputRef = useRef(null);

  const filtered = useMemo(
    () => applyFilters(rawAssets || [], { query, category, sortBy }),
    [rawAssets, query, category, sortBy],
  );

  function handleUploadClick() {
    fileInputRef.current?.click();
  }
  async function handleFiles(e) {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      try { await uploadFile(file); } catch (err) { console.error("Upload failed:", err.message); }
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-4xl" showCloseButton title="Pick an asset">
      <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by file name…"
          className="flex-1 min-w-[180px] text-[13px] bg-paper border border-silver/30 rounded-md px-3 py-1.5 focus:border-plum focus:outline-none"
        />
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="text-[12px] bg-paper border border-silver/30 rounded-md px-2 py-1.5"
        >
          {SORTS.map((s) => (
            <option key={s.id} value={s.id}>Sort: {s.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleUploadClick}
          disabled={isUploading}
          className="text-[12px] bg-plum text-white px-3 py-1.5 rounded-md hover:bg-plum/90 disabled:opacity-60"
        >
          {isUploading ? "Uploading…" : "Upload new"}
        </button>
      </div>

      {/* Category chips */}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`text-[11px] px-2.5 py-1 rounded-full border transition-colors ${
              category === c.id
                ? "bg-plum text-white border-plum"
                : "bg-white text-ink border-slate/25 hover:border-slate"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="max-h-[60vh] overflow-y-auto pr-1">
        <AssetPickerGrid
          assets={filtered}
          selectedId={selectedAssetId}
          onSelect={(a) => {
            onPick(a);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}

// Pure filter/sort — testable independently.
export function applyFilters(assets, { query, category, sortBy }) {
  let out = assets.filter((a) => {
    if (category && category !== "all") {
      if (category === "other") {
        if (a.asset_category && ["product", "lifestyle", "logo"].includes(a.asset_category)) return false;
      } else if (a.asset_category !== category) {
        return false;
      }
    }
    if (query && query.trim()) {
      const q = query.toLowerCase();
      const name = (a.file_name || "").toLowerCase();
      if (!name.includes(q)) return false;
    }
    return true;
  });
  if (sortBy === "resolution") {
    out = [...out].sort((a, b) => (b.resolution_score || 0) - (a.resolution_score || 0));
  } else {
    out = [...out].sort((a, b) => {
      const at = new Date(a.created_at || 0).getTime();
      const bt = new Date(b.created_at || 0).getTime();
      return bt - at;
    });
  }
  return out;
}
