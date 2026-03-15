"use client";

import { LoadingSpinner } from "@/components/ui";
import AssetCardCompact from "./AssetCardCompact";

export default function HomeAssetsPanelContent({
  isLoading,
  assets,
  isDragging,
  onDragOver,
  onDragLeave,
  onDrop,
  onRename,
  onDelete,
  onCategoryChange,
  isCollapsed,
}) {
  if (isLoading) {
    return (
      <div
        className="flex-1 min-h-0 flex items-center justify-center py-6 overflow-y-auto"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <LoadingSpinner size="sm" />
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
        <div
          className={`py-6 text-center rounded-lg border-2 border-dashed transition-colors ${isDragging
              ? "border-plum/50 bg-plum/5 text-plum"
              : "border-slate/20 text-slate/70"
            }`}
        >
          <p className="text-xs">{isDragging ? "Drop to upload" : "No assets yet"}</p>
          <p className="text-[10px] mt-1">
            {isDragging ? "Images & PDFs up to 10MB" : "Use Upload or drag files here"}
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
      <div className={`grid ${isCollapsed ? "grid-cols-1" : "grid-cols-3"} gap-3`}>
        {assets.map((asset) => (
          <AssetCardCompact
            key={asset.id}
            asset={asset}
            onRename={onRename}
            onDelete={onDelete}
            onCategoryChange={onCategoryChange}
          />
        ))}
      </div>
    </div>
  );
}
