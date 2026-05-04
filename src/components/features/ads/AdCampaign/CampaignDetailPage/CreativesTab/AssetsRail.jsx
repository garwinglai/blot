"use client";

import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";

/**
 * Right-rail asset grid. Native HTML5 drag — each tile sets the asset's
 * id + signed URL on dataTransfer so an angle slot can read them on drop.
 * Empty state offers an inline upload to the existing /api/assets/upload.
 */
export default function AssetsRail({
  assets,
  isLoading,
  onUploadClick,
  onAssetDragStart,
}) {
  return (
    <aside className="border-l border-slate/15 bg-paper/40 flex flex-col h-full overflow-hidden">
      <div className="px-3 py-2.5 border-b border-slate/10 flex items-center justify-between shrink-0">
        <div>
          <h3 className="text-[12px] font-semibold text-ink uppercase tracking-wide">Assets</h3>
          <p className="text-[11px] text-slate/70 mt-0.5">Drag onto an angle</p>
        </div>
        <button
          type="button"
          onClick={onUploadClick}
          className="text-[11px] text-plum hover:text-plum/80 inline-flex items-center gap-1"
        >
          <ArrowUpTrayIcon className="w-3 h-3" />
          Upload
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-2.5">
        {isLoading ? (
          <p className="text-[12px] text-slate/60 text-center py-6">Loading…</p>
        ) : assets.length === 0 ? (
          <button
            type="button"
            onClick={onUploadClick}
            className="w-full border border-dashed border-slate/30 rounded-lg py-8 px-3 text-[12px] text-slate/60 hover:bg-slate/5 hover:text-ink transition-colors"
          >
            <ArrowUpTrayIcon className="w-4 h-4 mx-auto mb-1.5" />
            Upload your first asset
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {assets.map((asset) => (
              <AssetTile key={asset.id} asset={asset} onDragStart={onAssetDragStart} />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function AssetTile({ asset, onDragStart }) {
  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, asset)}
      className="group relative aspect-square rounded-md overflow-hidden border border-slate/15 bg-slate/5 cursor-grab active:cursor-grabbing hover:border-plum/40 transition-colors"
      title={asset.name}
    >
      {asset.url ? (
        <img
          src={asset.url}
          alt={asset.name}
          className="w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center text-[10px] text-slate/50">No preview</div>
      )}
      <div className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
        <p className="text-[10px] text-white truncate">{asset.name}</p>
      </div>
    </div>
  );
}
