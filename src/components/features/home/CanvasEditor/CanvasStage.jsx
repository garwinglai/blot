"use client";

import { useRef, useEffect, useState, useMemo } from "react";
import dynamic from "next/dynamic";

const CanvasKonva = dynamic(() => import("./CanvasKonva"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full min-h-[300px] bg-[#f5f5f5] rounded-lg flex items-center justify-center">
      <span className="text-slate text-sm">Loading canvas...</span>
    </div>
  ),
});

export default function CanvasStage({
  stageRef,
  layers,
  canvasSize,
  selectedLayerId,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
  toolMode,
  onAddText,
  onDropImage,
  canvasRegionRef,
}) {
  const containerRef = useRef(null);
  const [containerSize, setContainerSize] = useState({ width: 600, height: 500 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setContainerSize({ width, height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = Math.min(
    (containerSize.width - 32) / canvasSize.width,
    (containerSize.height - 32) / canvasSize.height,
    1
  );

  const sortedLayers = useMemo(
    () => [...layers].sort((a, b) => a.layer_order - b.layer_order),
    [layers]
  );

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    try {
      const json = e.dataTransfer.getData("application/json");
      if (!json) return;
      const data = JSON.parse(json);
      if (!data.url) return;
      const rect = containerRef.current.getBoundingClientRect();
      const stageX = e.clientX - rect.left;
      const stageY = e.clientY - rect.top;
      const oX = (containerSize.width - canvasSize.width * scale) / 2;
      const oY = (containerSize.height - canvasSize.height * scale) / 2;
      const x = (stageX - oX) / scale - 100;
      const y = (stageY - oY) / scale - 100;
      onDropImage?.(data.url, data.name || "Image", x, y);
    } catch {}
  };

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[300px] rounded-lg overflow-hidden flex items-center justify-center"
      style={{ background: "repeating-conic-gradient(#e0e0e0 0% 25%, #f5f5f5 0% 50%) 50% / 20px 20px" }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <CanvasKonva
        stageRef={stageRef}
        canvasWidth={canvasSize.width}
        canvasHeight={canvasSize.height}
        containerWidth={containerSize.width}
        containerHeight={containerSize.height}
        scale={scale}
        sortedLayers={sortedLayers}
        selectedLayerId={selectedLayerId}
        onSelectLayer={onSelectLayer}
        onTransformLayer={onTransformLayer}
        onTextChange={onTextChange}
        toolMode={toolMode}
        onAddText={onAddText}
        canvasRegionRef={canvasRegionRef}
      />
    </div>
  );
}
