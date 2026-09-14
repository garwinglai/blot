"use client";

import { SkeletonCards } from "@/components/ui";
import AssetCardCompact from "./AssetCardCompact";

/**
 * Masonry columns, not a grid, because assets come in mixed aspect ratios and a
 * grid row is as tall as its tallest cell. Cards keep their real shape.
 *
 * Four columns is the ceiling, so the default panel width reads the same on
 * every monitor.
 *
 * The breakpoints are container queries, not viewport ones, because the panel is
 * resizable. Needs the `@container` on the scroller below.
 */
const MASONRY_COLUMNS =
  "columns-1 @min-[300px]:columns-2 @min-[440px]:columns-3 @min-[600px]:columns-4";

/** The skeleton is a grid of squares, so it needs the same counts spelled its way. */
const SKELETON_COLUMNS =
  "grid-cols-1 @min-[300px]:grid-cols-2 @min-[440px]:grid-cols-3 @min-[600px]:grid-cols-4";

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
  // Placeholders use the same column counts as the real cards, so assets land
  // where the rectangles already are.
  if (isLoading) {
    return (
      <div
        className="@container flex-1 overflow-y-auto min-h-0 py-3 px-2"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <SkeletonCards
          count={isCollapsed ? 4 : 8}
          label="Loading assets"
          gridClassName={isCollapsed ? "grid-cols-1" : SKELETON_COLUMNS}
        />
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div
        className={`@container flex-1 overflow-y-auto min-h-0 py-3 px-2 flex items-center justify-center ${isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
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
      className={`@container flex-1 overflow-y-auto min-h-0 py-3 px-2 transition-colors ${isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
        }`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className={`gap-3 ${isCollapsed ? "columns-1" : MASONRY_COLUMNS}`}>
        {assets.map((asset) => (
          // gap-3 above is the COLUMN gap only — columns have no row gap, so the
          // space between stacked cards is this mb-3. break-inside-avoid is what
          // stops a card being sliced in half across a column boundary.
          <div key={asset.id} className="mb-3 break-inside-avoid">
            <AssetCardCompact
              asset={asset}
              onRename={onRename}
              onCategoryChange={onCategoryChange}
              selected={selectedIds?.has(asset.id)}
              onToggleSelect={onToggleSelect}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
