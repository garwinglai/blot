"use client";

import { SkeletonCards } from "@/components/ui";
import AssetCardCompact from "./AssetCardCompact";
import { dealIntoColumns } from "./masonryColumns";
import useColumnCount from "./useColumnCount";

/**
 * The skeleton is a grid of squares sized by container queries, with the same
 * breakpoints as columnCountFor. Needs the `@container` on its scroller.
 */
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
  const [scrollerRef, columnCount] = useColumnCount();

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
          <p className={`text-[11px] mt-1 transition-colors ${isDragging ? "text-plum" : "text-slate"}`}>
            {isDragging ? "Images & PDFs up to 10MB, videos up to 100MB" : "Use Upload or drag files here"}
          </p>
        </div>
      </div>
    );
  }

  /**
   * Masonry, not a grid, because assets come in mixed aspect ratios and a grid
   * row is as tall as its tallest cell. Cards keep their real shape.
   *
   * Dealt into flex columns rather than CSS `columns`, because CSS columns fill
   * the first column top to bottom. Dealing keeps the newest-first list reading
   * left to right, row by row.
   */
  const columns = dealIntoColumns(assets, isCollapsed ? 1 : columnCount);

  return (
    <div
      ref={scrollerRef}
      className={`flex-1 overflow-y-auto min-h-0 py-3 px-2 transition-colors ${isDragging ? "ring-2 ring-inset ring-plum/50 bg-plum/5" : ""
        }`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="flex items-start gap-3">
        {columns.map((column, i) => (
          <div key={i} className="flex min-w-0 flex-1 flex-col gap-3">
            {column.map((asset) => (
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
        ))}
      </div>
    </div>
  );
}
