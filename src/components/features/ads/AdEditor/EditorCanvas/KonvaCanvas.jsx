"use client";

import { Stage, Layer } from "react-konva";
import CanvasLayer from "./CanvasLayer";
import TextLayer from "./TextLayer";

/**
 * Inner Konva canvas component (client-only, no SSR)
 * Supports image layers and text layers.
 */
export default function KonvaCanvas({
  stageRef,
  canvasWidth,
  canvasHeight,
  scale,
  sortedLayers,
  selectedLayerId,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
}) {
  // Clear selection when clicking on empty area
  const handleStageClick = (e) => {
    if (e.target === e.target.getStage()) {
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
      }}
    >
      {/* Image and text layers */}
      <Layer>
        {sortedLayers.map((layer) =>
          layer.type === "text" ? (
            <TextLayer
              key={layer.id}
              layer={layer}
              isSelected={selectedLayerId === layer.id}
              onSelect={() => onSelectLayer(layer.id)}
              onTransformEnd={(transform) => onTransformLayer(layer.id, transform)}
              onDragEnd={(transform) => onTransformLayer(layer.id, transform)}
              onTextChange={(text) => onTextChange?.(layer.id, text)}
              stageRef={stageRef}
            />
          ) : (
            <CanvasLayer
              key={layer.id}
              layer={layer}
              isSelected={selectedLayerId === layer.id}
              onSelect={() => onSelectLayer(layer.id)}
              onTransformEnd={(transform) => onTransformLayer(layer.id, transform)}
              onDragEnd={(transform) => onTransformLayer(layer.id, transform)}
            />
          )
        )}
      </Layer>
    </Stage>
  );
}
