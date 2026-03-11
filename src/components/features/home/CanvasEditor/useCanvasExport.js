"use client";

import { useRef, useCallback } from "react";

export default function useCanvasExport() {
  const stageRef = useRef(null);
  const canvasRegionRef = useRef(null);

  const exportToDataUrl = useCallback((pixelRatio = 2, withBackground = true) => {
    const stage = stageRef.current;
    if (!stage) return null;

    const opts = canvasRegionRef.current
      ? {
          x: canvasRegionRef.current.x,
          y: canvasRegionRef.current.y,
          width: canvasRegionRef.current.width,
          height: canvasRegionRef.current.height,
          pixelRatio: pixelRatio / canvasRegionRef.current.scale,
        }
      : { pixelRatio };

    if (!withBackground) {
      return stage.toDataURL({ ...opts, mimeType: "image/png" });
    }

    const stageCanvas = stage.toCanvas(opts);
    const composite = document.createElement("canvas");
    composite.width = stageCanvas.width;
    composite.height = stageCanvas.height;
    const ctx = composite.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, composite.width, composite.height);
    ctx.drawImage(stageCanvas, 0, 0);
    return composite.toDataURL("image/png");
  }, []);

  const downloadImage = useCallback(
    (title = "canvas-export", withBackground = true) => {
      const dataUrl = exportToDataUrl(2, withBackground);
      if (!dataUrl) return;
      const link = document.createElement("a");
      link.download = `${title.replace(/\s+/g, "-").toLowerCase() || "export"}.png`;
      link.href = dataUrl;
      link.click();
    },
    [exportToDataUrl]
  );

  const saveToAssets = useCallback(
    async (title, uploadFileFn, withBackground = true) => {
      const dataUrl = exportToDataUrl(2, withBackground);
      if (!dataUrl || !uploadFileFn) return;
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const fileName = `${title?.replace(/\s+/g, "-").toLowerCase() || "canvas-export"}.png`;
      const file = new File([blob], fileName, { type: "image/png" });
      await uploadFileFn(file);
    },
    [exportToDataUrl]
  );

  return { stageRef, canvasRegionRef, exportToDataUrl, downloadImage, saveToAssets };
}
