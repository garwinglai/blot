"use client";

import { useState } from "react";
import { Button, LoadingPlaceholder } from "@/components/ui";
import { useAdLayers, useAdEditor } from "@/hooks";
import LayerPanel from "./LayerPanel";
import EditorCanvas from "./EditorCanvas";
import EditorToolbar from "./EditorToolbar";
import TextStylePanel from "./TextStylePanel";

/**
 * Main ad editor with Konva canvas and layer management.
 * Layer transforms, text styling, zoom, and export.
 */
export default function AdEditor({ ad, onBack }) {
  const [selectedLayerId, setSelectedLayerId] = useState(null);

  const {
    layers,
    isLoading,
    error,
    toggleVisibility,
    setOpacity,
    updateTransform,
    updateTextContent,
    updateTextStyle,
    refetch,
  } = useAdLayers(ad?.id);

  const { zoom, zoomIn, zoomOut, resetZoom, stageRef, downloadImage } =
    useAdEditor(ad?.image_width || 1024, ad?.image_height || 768);

  const handleTransformLayer = (layerId, transform) => {
    updateTransform(layerId, transform);
  };

  const handleFlipHorizontal = () => {
    if (!selectedLayerId) return;
    const layer = layers.find((l) => l.id === selectedLayerId);
    if (layer) {
      updateTransform(selectedLayerId, {
        ...layer.transform,
        scaleX: (layer.transform.scaleX || 1) * -1,
      });
    }
  };

  const handleFlipVertical = () => {
    if (!selectedLayerId) return;
    const layer = layers.find((l) => l.id === selectedLayerId);
    if (layer) {
      updateTransform(selectedLayerId, {
        ...layer.transform,
        scaleY: (layer.transform.scaleY || 1) * -1,
      });
    }
  };

  const handleDeleteLayer = () => {
    if (!selectedLayerId) return;
    toggleVisibility(selectedLayerId);
    setSelectedLayerId(null);
  };

  const handleLayerAdded = (newLayer) => {
    refetch();
    setSelectedLayerId(newLayer.id);
  };

  const selectedLayer = layers.find((l) => l.id === selectedLayerId);

  if (!ad) return null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={onBack} size="sm">
          ← Back to Preview
        </Button>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            onClick={() => downloadImage(`ad-${ad.id}.png`)}
            size="sm"
          >
            Export
          </Button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="p-3 bg-apricot/10 text-apricot-deep rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Toolbar */}
      {layers.length > 0 && (
        <EditorToolbar
          zoom={zoom}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          onZoomReset={resetZoom}
          selectedLayer={selectedLayer}
          onFlipHorizontal={handleFlipHorizontal}
          onFlipVertical={handleFlipVertical}
          onDeleteLayer={handleDeleteLayer}
          adId={ad.id}
          onLayerAdded={handleLayerAdded}
        />
      )}

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Canvas */}
        <div className="lg:col-span-3 min-h-[500px]">
          {isLoading ? (
            <LoadingPlaceholder text="Loading canvas..." />
          ) : layers.length > 0 ? (
            <EditorCanvas
              layers={layers}
              selectedLayerId={selectedLayerId}
              onSelectLayer={setSelectedLayerId}
              onTransformLayer={handleTransformLayer}
              onTextChange={updateTextContent}
              zoom={zoom}
              stageRef={stageRef}
            />
          ) : (
            <div className="relative rounded-xl overflow-hidden border border-silver/30 bg-silver/10">
              <img
                src={ad.image_url}
                alt="Original ad"
                className="w-full h-auto"
              />
            </div>
          )}
        </div>

        {/* Side Panel */}
        <div className="space-y-4">
          {/* Layer Panel */}
          <div className="bg-white rounded-xl border border-silver/30 p-3">
            {isLoading ? (
              <LoadingPlaceholder text="Loading layers..." />
            ) : (
              <LayerPanel
                layers={layers}
                selectedLayerId={selectedLayerId}
                onSelectLayer={setSelectedLayerId}
                onToggleVisibility={toggleVisibility}
                onOpacityChange={setOpacity}
              />
            )}
          </div>

          {/* Text Style Panel - shown when a text layer is selected */}
          {selectedLayer?.type === "text" && (
            <div className="bg-white rounded-xl border border-silver/30 p-3">
              <TextStylePanel
                layer={selectedLayer}
                onStyleChange={(style) => updateTextStyle(selectedLayerId, style)}
                onContentChange={(content) => updateTextContent(selectedLayerId, content)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
