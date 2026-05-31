"use client";

import ZoomControls from "./ZoomControls";
import TransformTools from "./TransformTools";
import AddAssetButton from "./AddAssetButton";
import AddTextButton from "./AddTextButton";

/**
 * Main toolbar for the editor canvas
 */
export default function EditorToolbar({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  selectedLayer,
  onFlipHorizontal,
  onFlipVertical,
  onDeleteLayer,
  adId,
  onLayerAdded,
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-2 bg-silver/10 rounded-lg">
      <div className="flex items-center gap-2">
        <ZoomControls
          zoom={zoom}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
          onReset={onZoomReset}
        />

        {/* Add Asset & Text Buttons */}
        {adId && (
          <div className="flex items-center gap-2 border-l border-charcoal/10 pl-2 ml-2">
            <AddAssetButton adId={adId} onLayerAdded={onLayerAdded} />
            <AddTextButton adId={adId} onLayerAdded={onLayerAdded} />
          </div>
        )}
      </div>

      <TransformTools
        selectedLayer={selectedLayer}
        onFlipHorizontal={onFlipHorizontal}
        onFlipVertical={onFlipVertical}
        onDelete={onDeleteLayer}
        disabled={!selectedLayer}
      />
    </div>
  );
}
