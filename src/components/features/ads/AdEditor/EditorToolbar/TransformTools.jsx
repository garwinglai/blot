"use client";

import { ArrowPathIcon, TrashIcon } from "@heroicons/react/24/outline";

/**
 * Transform tools for selected layer (flip, delete)
 */
export default function TransformTools({
  selectedLayer,
  onFlipHorizontal,
  onFlipVertical,
  onDelete,
  disabled,
}) {
  if (!selectedLayer || disabled) {
    return (
      <div className="flex items-center gap-1 bg-white rounded-lg border border-silver/30 p-1 opacity-50">
        <span className="px-2 py-1 text-xs text-slate">Select a layer</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1 bg-white rounded-lg border border-silver/30 p-1">
      <button
        onClick={onFlipHorizontal}
        className="p-1.5 rounded hover:bg-silver/20"
        title="Flip horizontal"
      >
        <svg className="w-4 h-4 text-slate" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
      </button>

      <button
        onClick={onFlipVertical}
        className="p-1.5 rounded hover:bg-silver/20"
        title="Flip vertical"
      >
        <svg className="w-4 h-4 text-slate rotate-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <path d="M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4" />
        </svg>
      </button>

      <div className="w-px h-4 bg-silver/30 mx-1" />

      <button
        onClick={onDelete}
        className="p-1.5 rounded hover:bg-apricot/10 text-apricot-deep"
        title="Delete layer"
      >
        <TrashIcon className="w-4 h-4" />
      </button>
    </div>
  );
}
