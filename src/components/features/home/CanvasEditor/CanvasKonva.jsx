"use client";

import { Stage, Layer, Group, Rect } from "react-konva";
import CanvasImageLayer from "./CanvasImageLayer";
import CanvasTextLayer from "./CanvasTextLayer";

export default function CanvasKonva({
  stageRef,
  canvasWidth,
  canvasHeight,
  containerWidth,
  containerHeight,
  scale,
  sortedLayers,
  selectedLayerId,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
  toolMode,
  onAddText,
  canvasRegionRef,
}) {
  const offsetX = (containerWidth - canvasWidth * scale) / 2;
  const offsetY = (containerHeight - canvasHeight * scale) / 2;

  // Keep canvasRegionRef in sync for export clipping
  if (canvasRegionRef) {
    canvasRegionRef.current = { x: offsetX, y: offsetY, width: canvasWidth * scale, height: canvasHeight * scale, scale };
  }

  const handleStageClick = (e) => {
    if (e.target !== e.target.getStage() && e.target.name() !== "canvasBg") return;
    const stage = e.target.getStage();
    const pointer = stage.getPointerPosition();
    const cx = (pointer.x - offsetX) / scale;
    const cy = (pointer.y - offsetY) / scale;

    if (toolMode === "text" && cx >= 0 && cx <= canvasWidth && cy >= 0 && cy <= canvasHeight) {
      onAddText?.(cx, cy);
    } else {
      onSelectLayer(null);
    }
  };

  return (
    <Stage
      ref={stageRef}
      width={containerWidth}
      height={containerHeight}
      onClick={handleStageClick}
      onTap={handleStageClick}
      style={{ cursor: toolMode === "text" ? "crosshair" : "default" }}
    >
      <Layer>
        <Group x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
          <Rect
            name="canvasBg"
            width={canvasWidth}
            height={canvasHeight}
            fill="#fff"
            shadowColor="rgba(0,0,0,0.1)"
            shadowBlur={8}
            shadowOffsetY={2}
          />
          {sortedLayers.map((layer) =>
            layer.type === "text" ? (
              <CanvasTextLayer
                key={layer.id}
                layer={layer}
                isSelected={selectedLayerId === layer.id}
                onSelect={() => onSelectLayer(layer.id)}
                onTransformEnd={(t) => onTransformLayer(layer.id, t)}
                onDragEnd={(t) => onTransformLayer(layer.id, t)}
                onTextChange={(text) => onTextChange?.(layer.id, text)}
                stageRef={stageRef}
              />
            ) : (
              <CanvasImageLayer
                key={layer.id}
                layer={layer}
                isSelected={selectedLayerId === layer.id}
                onSelect={() => onSelectLayer(layer.id)}
                onTransformEnd={(t) => onTransformLayer(layer.id, t)}
                onDragEnd={(t) => onTransformLayer(layer.id, t)}
              />
            )
          )}
        </Group>
      </Layer>
    </Stage>
  );
}
