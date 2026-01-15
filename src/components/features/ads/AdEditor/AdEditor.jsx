"use client";

import { useState, useCallback, useRef } from "react";
import { Button, LoadingPlaceholder } from "@/components/ui";
import { useAdLayers, useAdEditor } from "@/hooks";
import LayerPanel from "./LayerPanel";
import EditorCanvas from "./EditorCanvas";
import EditorToolbar from "./EditorToolbar";
import AIEditPanel from "./AIEditPanel";
import TextStylePanel from "./TextStylePanel";

/**
 * Main ad editor with Konva canvas and layer management
 * Now supports brush-based localized AI editing
 */
export default function AdEditor({ ad, onBack }) {
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [brushMode, setBrushMode] = useState(false);
  const [brushSize, setBrushSize] = useState(40);
  const [maskLines, setMaskLines] = useState(null);
  const brushLayerRef = useRef(null);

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

  // Handle mask changes from brush painting
  const handleMaskChange = useCallback((lines) => {
    setMaskLines(lines);
  }, []);

  // Clear the mask using ref instead of global window mutation
  const handleClearMask = useCallback(() => {
    setMaskLines(null);
    // Clear via ref - no more global window pollution
    if (brushLayerRef.current?.clearMask) {
      brushLayerRef.current.clearMask();
    }
  }, []);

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

  const handleAIEditComplete = (updatedLayer) => {
    refetch();
  };

  const handleLayerAdded = (newLayer) => {
    refetch();
    setSelectedLayerId(newLayer.id);
  };

  const selectedLayer = layers.find((l) => l.id === selectedLayerId);
  const hasMask = maskLines && maskLines.length > 0;

  // Get base image layer for inpainting (layer_type is 'background' for the base image)
  const baseLayer = layers.find((l) => l.layer_type === "background" || l.type === "image");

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
        <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm">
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
          brushMode={brushMode}
          onBrushModeToggle={setBrushMode}
          brushSize={brushSize}
          onBrushSizeChange={setBrushSize}
          hasMask={hasMask}
          onClearMask={handleClearMask}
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
              brushLayerRef={brushLayerRef}
              brushMode={brushMode}
              brushSize={brushSize}
              onMaskChange={handleMaskChange}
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

          {/* Text Style Panel - shown when text layer is selected (in select mode) */}
          {!brushMode && selectedLayer?.type === "text" && (
            <div className="bg-white rounded-xl border border-silver/30 p-3">
              <TextStylePanel
                layer={selectedLayer}
                onStyleChange={(style) => updateTextStyle(selectedLayerId, style)}
                onContentChange={(content) => updateTextContent(selectedLayerId, content)}
              />
            </div>
          )}

          {/* AI Edit Panel - shown in brush mode or when image layer selected */}
          {layers.length > 0 && (brushMode || hasMask || selectedLayer?.type !== "text") && (
            <div className="bg-white rounded-xl border border-silver/30 p-3">
              <AIEditPanel
                selectedLayer={baseLayer}
                adId={ad.id}
                onEditComplete={handleAIEditComplete}
                disabled={isLoading}
                brushMode={brushMode}
                hasMask={hasMask}
                maskLines={maskLines}
                canvasWidth={ad.image_width || 1024}
                canvasHeight={ad.image_height || 768}
                stageRef={stageRef}
                onClearMask={handleClearMask}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
