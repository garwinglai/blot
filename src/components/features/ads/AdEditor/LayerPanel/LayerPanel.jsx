"use client";

import LayerItem from "./LayerItem";

/**
 * Panel showing all layers with controls
 */
export default function LayerPanel({
  layers,
  selectedLayerId,
  onSelectLayer,
  onToggleVisibility,
  onOpacityChange,
}) {
  if (!layers || layers.length === 0) {
    return (
      <div className="p-4 text-center text-slate text-sm">
        No layers yet. Click &quot;Edit Layers&quot; to decompose the image.
      </div>
    );
  }

  // Display layers in reverse order (top layer first)
  const sortedLayers = [...layers].sort(
    (a, b) => b.layer_order - a.layer_order
  );

  return (
    <div className="space-y-1">
      <h3 className="text-sm font-medium text-ink px-2 py-1">Layers</h3>
      <div className="space-y-1">
        {sortedLayers.map((layer) => (
          <LayerItem
            key={layer.id}
            layer={layer}
            isSelected={selectedLayerId === layer.id}
            onSelect={() => onSelectLayer(layer.id)}
            onToggleVisibility={() => onToggleVisibility(layer.id)}
            onOpacityChange={(opacity) => onOpacityChange(layer.id, opacity)}
          />
        ))}
      </div>
    </div>
  );
}
