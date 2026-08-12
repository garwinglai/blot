"use client";

import { useState, useMemo, useRef } from "react";
import { MagnifyingGlassIcon, PhotoIcon, ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { Modal } from "@/components/ui";
import { useAssets } from "@/hooks/brand";
import { isCompetitorReference } from "@/lib/assets/competitorReference";
import AssetFilterMenu from "./AssetFilterMenu";
import AssetPickerTile from "./AssetPickerTile";

const VIDEO_EXTS = [".mp4", ".mov", ".webm"];

function isVideoFile(file) {
  if ((file.type || "").startsWith("video/")) return true;
  const ext = "." + (file.name?.split(".").pop() ?? "").toLowerCase();
  return VIDEO_EXTS.includes(ext);
}

/**
 * Lightweight asset picker for the creative editor. Pulls from the same library
 * shown in the sidebar Assets panel — images and videos — with a funnel filter
 * to narrow to one kind.
 *
 * Selecting an asset closes the modal and calls onSelect with the asset id.
 *
 * `only` locks the modal to one kind ("image" | "video") and hides the filter —
 * for callers where the other kind can't work at all (an image model can't take
 * a video reference), so offering it would only produce a failure downstream.
 */
export default function AssetPickerModal({ isOpen, onClose, onSelect, selectedId, only = null }) {
  const { rawAssets, isLoading, uploadFile, uploadVideo, isUploading } = useAssets();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const fileRef = useRef(null);
  const kindFilter = only || filter;

  // Upload a file straight into the user's asset library (saved to the DB),
  // then select it so it's used immediately. Videos take the signed-URL path so
  // the bytes never hit the API body limit.
  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const asset = isVideoFile(file) ? await uploadVideo(file) : await uploadFile(file);
      if (asset?.id) onSelect(asset.id);
    } finally {
      e.target.value = "";
    }
  };

  const assets = useMemo(() => {
    const list = (rawAssets || []).filter((a) => {
      if (!a.url) return false;
      // ⚠️ A saved competitor ad is a REFERENCE, never the owner's own creative.
      // Favouriting one mirrors it into the library so it is taggable in chat,
      // which also means it would otherwise show up right here — one click from
      // being pushed to Meta under the owner's page. See
      // lib/assets/competitorReference.js.
      if (isCompetitorReference(a)) return false;
      const isVideo = (a.mime_type || "").startsWith("video/");
      if (kindFilter === "video") return isVideo;
      if (kindFilter === "image") return !isVideo;
      return true;
    });
    if (!query.trim()) return list;
    const q = query.trim().toLowerCase();
    return list.filter((a) => (a.file_name || "").toLowerCase().includes(q));
  }, [rawAssets, query, kindFilter]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Choose an asset"
      maxWidth="max-w-3xl"
      showCloseButton
    >
      {/* Search + filter + upload */}
      <div className="flex items-center gap-2 mb-4">
        <div className="relative flex-1">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate/55" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search assets…"
            className="w-full text-[13px] pl-9 pr-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
          />
        </div>
        {!only && <AssetFilterMenu value={filter} onChange={setFilter} />}
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={isUploading}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-[13px] font-medium rounded-md bg-plum text-cream hover:bg-plum/90 transition-colors disabled:opacity-50"
        >
          <ArrowUpTrayIcon className="w-4 h-4" />
          {isUploading ? "Uploading…" : "Upload"}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={only === "image" ? "image/*" : "image/*,video/mp4,video/quicktime,video/webm"}
          className="hidden"
          onChange={handleUpload}
        />
      </div>

      {/* Grid */}
      <div className="max-h-[60vh] overflow-y-auto -mx-2 px-2">
        {isLoading ? (
          <p className="text-[12px] text-slate/60 py-8 text-center">Loading assets…</p>
        ) : assets.length === 0 ? (
          <EmptyGrid query={query} filter={kindFilter} />
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
            {assets.map((asset) => (
              <AssetPickerTile
                key={asset.id}
                asset={asset}
                isSelected={asset.id === selectedId}
                onSelect={onSelect}
              />
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Empty state, worded for whichever of search or filter emptied the grid. */
function EmptyGrid({ query, filter }) {
  const kind = filter === "video" ? "videos" : filter === "image" ? "images" : "assets";
  return (
    <div className="py-12 text-center">
      <PhotoIcon className="w-10 h-10 mx-auto text-slate/30 mb-2" />
      <p className="text-[13px] text-ink mb-1">
        {query ? `No ${kind} match that search` : `No ${kind} yet`}
      </p>
      <p className="text-[12px] text-slate/60">
        {query ? "Try a different name." : "Upload here or in the Assets panel to use them."}
      </p>
    </div>
  );
}
