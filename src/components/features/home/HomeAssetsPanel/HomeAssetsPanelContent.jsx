"use client";

import { SkeletonCards } from "@/components/ui";
import AssetCardCompact from "./AssetCardCompact";

/**
 * ⚠️ COLUMNS, NOT A GRID, BECAUSE THE THUMBNAILS ARE NO LONGER ONE SHAPE. Assets
 * run 1:1 product shots, 4:5 and 9:16 verticals, wide logos and 16:9 video
 * frames, and a grid row is as tall as its tallest cell — so one story-format
 * asset padded the rest of its row with dead space, and every card cropped to a
 * square lied about the file underneath it. Cards flow down each column and pack
 * against whatever is above them instead. Same masonry the Ad Library wall uses.
 *
 * ⚠️ FOUR COLUMNS AT THE PANEL'S DEFAULT WIDTH, AND FOUR IS THE CEILING. The
 * panel opens at two thirds of the workspace, which is ~650px of content on a
 * 1024px window and more on anything bigger, so 600px is the width at which the
 * fourth column is guaranteed at rest. Dragging the splitter in drops it to 3
 * then 2. Nothing goes to 5: the default width is meant to read the same on
 * every monitor, and a 1920px screen would otherwise open on a different layout
 * than a laptop does.
 *
 * The breakpoints are container queries, not viewport ones — the panel is
 * resizable, so the viewport says nothing about how wide this list is. Needs the
 * `@container` on the scroller below.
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
  // ⚠️ CENTRED SPINNER → CARDS IN PLACE. A spinner in the middle of an empty
  // panel says "something is happening" and nothing about what, then the grid
  // dropped in from the top and shoved the scroll position. The placeholders
  // use the same columns the real cards do, so the assets land where the
  // rectangles already are.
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
