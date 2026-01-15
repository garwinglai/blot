"use client";

import { useRef, useEffect, useState } from "react";
import dynamic from "next/dynamic";

// Dynamic import the entire canvas content for SSR compatibility
const KonvaCanvas = dynamic(() => import("./KonvaCanvas"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[400px] bg-[#f5f5f5] rounded-lg flex items-center justify-center">
      <span className="text-slate">Loading canvas...</span>
    </div>
  ),
});

/**
 * Main Konva canvas for layer editing
 * Supports image layers, text layers, and brush painting for masks
 */
export default function EditorCanvas({
  layers,
  selectedLayerId,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
  zoom = 1,
  stageRef,
  brushLayerRef,
  brushMode = false,
  brushSize = 40,
  onMaskChange,
}) {
  const containerRef = useRef(null);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 });

  // Get canvas dimensions from first layer or default
  const canvasWidth = layers[0]?.transform?.width || 1024;
  const canvasHeight = layers[0]?.transform?.height || 768;

  // Update container size on mount and resize
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Calculate scale to fit canvas in container
  const scale = Math.min(
    (containerSize.width - 40) / canvasWidth,
    (containerSize.height - 40) / canvasHeight,
    1
  ) * zoom;

  // Sort layers by order
  const sortedLayers = [...layers].sort((a, b) => a.layer_order - b.layer_order);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[400px] bg-[#f5f5f5] rounded-lg overflow-hidden flex items-center justify-center"
      style={{ background: "repeating-conic-gradient(#e0e0e0 0% 25%, #f5f5f5 0% 50%) 50% / 20px 20px" }}
    >
      <KonvaCanvas
        stageRef={stageRef}
        brushLayerRef={brushLayerRef}
        canvasWidth={canvasWidth}
        canvasHeight={canvasHeight}
        scale={scale}
        sortedLayers={sortedLayers}
        selectedLayerId={selectedLayerId}
        onSelectLayer={onSelectLayer}
        onTransformLayer={onTransformLayer}
        onTextChange={onTextChange}
        brushMode={brushMode}
        brushSize={brushSize}
        onMaskChange={onMaskChange}
      />
    </div>
  );
}
