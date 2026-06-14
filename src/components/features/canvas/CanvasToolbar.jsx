"use client";

import { CursorArrowRaysIcon, PaintBrushIcon, XMarkIcon } from "@heroicons/react/24/outline";

const TOOLS = [
  { id: "select", icon: CursorArrowRaysIcon, label: "Smart Select" },
  { id: "brush", icon: PaintBrushIcon, label: "Brush" },
];

/**
 * Tool switch for the Canvas studio. Smart Select clicks an object; Brush paints
 * a freeform apricot region. "Clear" drops the current selection.
 */
export default function CanvasToolbar({ tool, onSetTool, hasSelection, onClear, busy, disabled }) {
  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <div className="flex items-center gap-1 p-0.5 bg-slate/10 rounded-lg">
        {TOOLS.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            onClick={() => onSetTool(id)}
            disabled={busy || disabled}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md transition-colors disabled:opacity-50 ${
              tool === id ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>
      {hasSelection && (
        <button
          type="button"
          onClick={onClear}
          className="flex items-center gap-1 px-2 py-1.5 text-[12px] text-slate hover:text-ink transition-colors"
        >
          <XMarkIcon className="w-3.5 h-3.5" />
          Clear
        </button>
      )}
    </div>
  );
}
