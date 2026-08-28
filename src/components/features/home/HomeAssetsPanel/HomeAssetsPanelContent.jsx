"use client";

import { SkeletonCards } from "@/components/ui";
import AssetCardCompact from "./AssetCardCompact";

export default function HomeAssetsPanelContent({
  isLoading,
  assets,
  isDragging,
  onDragOver,
  onDragLeave,
  onDrop,
  onRename,
  onCategoryChange,
  isCollapsed,
  selectedIds,
  onToggleSelect,
}) {
  // ⚠️ CENTRED SPINNER → CARDS IN PLACE. A spinner in the middle of an empty
  // panel says "something is happening" and nothing about what, then the grid
  // dropped in from the top and shoved the scroll position. The placeholders
  // use the same columns the real cards do, so the assets land where the
  // rectangles already are.
  if (isLoading) {
    return (
      <div
        className="flex-1 overflow-y-auto min-h-0 py-3 px-2"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <SkeletonCards
          count={isCollapsed ? 4 : 8}
          label="Loading assets"
          gridClassName={
            isCollapsed
              ? "grid-cols-1"
              : "[grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]"
          }
        />
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div
        className={`flex-1 overflow-y-auto min-h-0 py-3 px-2 flex items-center justify-center ${isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
          }`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <div className="py-6 text-center">
          <img src="/blottie/tilting.png" alt="" className="h-10 w-10 mx-auto mb-2 opacity-30" />
          <p className={`text-xs transition-colors ${isDragging ? "text-plum" : "text-slate"}`}>
            {isDragging ? "Drop to upload" : "No assets yet"}
          </p>
          <p className={`text-[10px] mt-1 transition-colors ${isDragging ? "text-plum/70" : "text-slate/40"}`}>
            {isDragging ? "Images & PDFs up to 10MB, videos up to 100MB" : "Use Upload or drag files here"}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex-1 overflow-y-auto min-h-0 py-3 px-2 transition-colors ${isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
        }`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div
        className={`grid gap-3 ${
          isCollapsed
            ? "grid-cols-1"
            : "[grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]"
        }`}
      >
        {assets.map((asset) => (
          <AssetCardCompact
            key={asset.id}
            asset={asset}
            onRename={onRename}
            onCategoryChange={onCategoryChange}
            selected={selectedIds?.has(asset.id)}
            onToggleSelect={onToggleSelect}
          />
        ))}
      </div>
    </div>
  );
}
