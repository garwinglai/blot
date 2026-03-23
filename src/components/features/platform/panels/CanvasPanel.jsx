"use client";

import { useEffect } from "react";
import { useBrandKit } from "@/hooks";
import { useCanvas } from "@/contexts/CanvasContext";
import { useAssets } from "@/hooks";
import { CanvasEditor, CanvasEditorToolbar } from "@/components/features/home/CanvasEditor";

export default function CanvasPanel() {
  const { canvas, canvasExport } = useCanvas();
  const { brandKit } = useBrandKit();
  const { uploadFile } = useAssets();

  const brandFonts = Array.isArray(brandKit?.typography_styles)
    ? brandKit.typography_styles.map((t) => t.font_family).filter(Boolean)
    : [];

  // Auto-open canvas when panel mounts
  useEffect(() => {
    if (!canvas.isOpen) canvas.open();
  }, []);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="shrink-0 p-3 flex items-center gap-2">
        <h2 className="text-lg font-semibold text-ink flex-1">Canvas</h2>
        <CanvasEditorToolbar
          isOpen={canvas.isOpen}
          onToggle={canvas.toggle}
          toolMode={canvas.toolMode}
          onSetToolMode={canvas.setToolMode}
          hasSelection={!!canvas.selectedLayerId}
          onDelete={() => canvas.removeLayer(canvas.selectedLayerId)}
          onExport={(withBg) => canvasExport.downloadImage(canvas.title, withBg)}
          onSave={(withBg) => canvasExport.saveToAssets(canvas.title, uploadFile, withBg)}
        />
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">
        <CanvasEditor
          stageRef={canvasExport.stageRef}
          layers={canvas.layers}
          canvasSize={canvas.canvasSize}
          selectedLayerId={canvas.selectedLayerId}
          selectedLayer={canvas.selectedLayer}
          toolMode={canvas.toolMode}
          title={canvas.title}
          onTitleChange={canvas.setTitle}
          onSetCanvasSize={(w, h) => canvas.setCanvasSize({ width: w, height: h })}
          onSelectLayer={canvas.selectLayer}
          onTransformLayer={(id, t) => canvas.updateTransform(id, t)}
          onTextChange={(id, text) => canvas.updateTextContent(id, text)}
          onAddText={(x, y) => canvas.addTextLayer(x, y)}
          onDropImage={(url, name, x, y) => canvas.addImageLayer(url, name, x, y)}
          onStyleChange={(id, partial) => canvas.updateTextStyle(id, partial)}
          onDeleteLayer={canvas.removeLayer}
          brandFonts={brandFonts}
          canvasRegionRef={canvasExport.canvasRegionRef}
        />
      </div>
    </div>
  );
}
