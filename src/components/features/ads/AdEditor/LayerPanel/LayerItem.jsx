"use client";

import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";

/**
 * Single layer row with visibility toggle and opacity control
 */
export default function LayerItem({
  layer,
  isSelected,
  onSelect,
  onToggleVisibility,
  onOpacityChange,
}) {
  return (
    <div
      className={`flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors ${
        isSelected
          ? "bg-azure/10 border border-azure/30"
          : "hover:bg-silver/20 border border-transparent"
      }`}
      onClick={onSelect}
    >
      {/* Thumbnail */}
      <div className="w-10 h-10 rounded overflow-hidden bg-silver/20 flex-shrink-0">
        <img
          src={layer.image_url}
          alt={layer.name}
          className="w-full h-full object-cover"
        />
      </div>

      {/* Layer Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink truncate">{layer.name}</p>
        <p className="text-xs text-slate capitalize">{layer.layer_type}</p>
      </div>

      {/* Visibility Toggle */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleVisibility();
        }}
        className="p-1.5 rounded hover:bg-silver/30 transition-colors"
      >
        {layer.is_visible ? (
          <EyeIcon className="w-4 h-4 text-slate" />
        ) : (
          <EyeSlashIcon className="w-4 h-4 text-slate/50" />
        )}
      </button>

      {/* Opacity Slider */}
      <input
        type="range"
        min="0"
        max="100"
        value={Math.round(layer.opacity * 100)}
        onChange={(e) => onOpacityChange(parseInt(e.target.value) / 100)}
        onClick={(e) => e.stopPropagation()}
        className="w-16 h-1 accent-azure"
      />
    </div>
  );
}
