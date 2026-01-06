"use client";

import { useState, useCallback, useRef } from "react";

/**
 * Hook for managing canvas editor state
 */
export function useAdEditor(initialWidth = 1024, initialHeight = 768) {
  // Canvas state
  const [canvasSize, setCanvasSize] = useState({
    width: initialWidth,
    height: initialHeight,
  });
  const [zoom, setZoom] = useState(1);
  const [selectedLayerId, setSelectedLayerId] = useState(null);

  // Refs for Konva
  const stageRef = useRef(null);
  const transformerRef = useRef(null);

  /**
   * Zoom controls
   */
  const zoomIn = useCallback(() => {
    setZoom((prev) => Math.min(prev + 0.1, 3));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((prev) => Math.max(prev - 0.1, 0.25));
  }, []);

  const zoomToFit = useCallback(() => {
    setZoom(1);
  }, []);

  const resetZoom = useCallback(() => {
    setZoom(1);
  }, []);

  /**
   * Selection
   */
  const selectLayer = useCallback((layerId) => {
    setSelectedLayerId(layerId);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedLayerId(null);
  }, []);

  /**
   * Export canvas to image
   */
  const exportToImage = useCallback(
    (options = {}) => {
      if (!stageRef.current) return null;

      const { pixelRatio = 2, mimeType = "image/png" } = options;

      return stageRef.current.toDataURL({
        pixelRatio,
        mimeType,
      });
    },
    []
  );

  /**
   * Download canvas as image
   */
  const downloadImage = useCallback(
    (filename = "ad-export.png") => {
      const dataUrl = exportToImage();
      if (!dataUrl) return;

      const link = document.createElement("a");
      link.download = filename;
      link.href = dataUrl;
      link.click();
    },
    [exportToImage]
  );

  return {
    // Canvas state
    canvasSize,
    setCanvasSize,
    zoom,
    setZoom,

    // Selection
    selectedLayerId,
    selectLayer,
    clearSelection,

    // Zoom controls
    zoomIn,
    zoomOut,
    zoomToFit,
    resetZoom,

    // Refs
    stageRef,
    transformerRef,

    // Export
    exportToImage,
    downloadImage,
  };
}
