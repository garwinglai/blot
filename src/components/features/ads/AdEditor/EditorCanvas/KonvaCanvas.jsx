"use client";

import { Stage, Layer } from "react-konva";
import CanvasLayer from "./CanvasLayer";
import TextLayer from "./TextLayer";
import BrushLayer from "./BrushLayer";

/**
 * Inner Konva canvas component (client-only, no SSR)
 * Supports image layers, text layers, and brush painting for masks
 */
export default function KonvaCanvas({
  stageRef,
  brushLayerRef,
  canvasWidth,
  canvasHeight,
  scale,
  sortedLayers,
  selectedLayerId,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
  brushMode = false,
  brushSize = 40,
  onMaskChange,
}) {
  // Clear selection when clicking on empty area (only if not in brush mode)
  const handleStageClick = (e) => {
    if (!brushMode && e.target === e.target.getStage()) {
      onSelectLayer(null);
    }
  };

  return (
    <Stage
      ref={stageRef}
      width={canvasWidth * scale}
      height={canvasHeight * scale}
      scaleX={scale}
      scaleY={scale}
      onClick={handleStageClick}
      onTap={handleStageClick}
      style={{
        background: "#fff",
        boxShadow: "0 2px 8px rgba(0,0,0,0.1)",
        cursor: brushMode ? "crosshair" : "default",
      }}
    >
      {/* Image and text layers */}
      <Layer>
        {sortedLayers.map((layer) =>
          layer.type === "text" ? (
            <TextLayer
              key={layer.id}
              layer={layer}
              isSelected={!brushMode && selectedLayerId === layer.id}
              onSelect={() => !brushMode && onSelectLayer(layer.id)}
              onTransformEnd={(transform) => onTransformLayer(layer.id, transform)}
              onDragEnd={(transform) => onTransformLayer(layer.id, transform)}
              onTextChange={(text) => onTextChange?.(layer.id, text)}
              stageRef={stageRef}
            />
          ) : (
            <CanvasLayer
              key={layer.id}
              layer={layer}
              isSelected={!brushMode && selectedLayerId === layer.id}
              onSelect={() => !brushMode && onSelectLayer(layer.id)}
              onTransformEnd={(transform) => onTransformLayer(layer.id, transform)}
              onDragEnd={(transform) => onTransformLayer(layer.id, transform)}
            />
          )
        )}
      </Layer>

      {/* Brush layer for painting masks */}
      <Layer>
        <BrushLayer
          ref={brushLayerRef}
          isActive={brushMode}
          brushSize={brushSize}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          onMaskChange={onMaskChange}
        />
      </Layer>
    </Stage>
  );
}
