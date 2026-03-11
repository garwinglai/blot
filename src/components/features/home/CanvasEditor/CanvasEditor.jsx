"use client";

import { useState, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { ASPECT_PRESETS } from "./useCanvasEditor";
import CanvasTextControls from "./CanvasTextControls";
import CanvasStage from "./CanvasStage";

export default function CanvasEditor({
  stageRef,
  layers,
  canvasSize,
  selectedLayerId,
  selectedLayer,
  toolMode,
  title,
  onTitleChange,
  onSetCanvasSize,
  onSelectLayer,
  onTransformLayer,
  onTextChange,
  onAddText,
  onDropImage,
  onStyleChange,
  onDeleteLayer,
  brandFonts,
  canvasRegionRef,
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      if (!selectedLayerId) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      onDeleteLayer(selectedLayerId);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selectedLayerId, onDeleteLayer]);

  const [showAspect, setShowAspect] = useState(false);
  const currentPreset = ASPECT_PRESETS.find(
    (p) => p.width === canvasSize.width && p.height === canvasSize.height
  );

  return (
    <div className="flex flex-col h-full min-h-0 gap-2">
      {/* Top bar: title + aspect ratio */}
      <div className="flex items-center gap-2 shrink-0 px-1">
        <input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="Untitled canvas"
          className="flex-1 min-w-0 text-sm font-medium bg-transparent border-none outline-none text-ink placeholder:text-slate/50"
        />
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAspect((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 text-[11px] text-slate bg-slate/10 rounded-md hover:bg-slate/20 transition-colors"
          >
            {currentPreset?.label || "Custom"}
            <ChevronDownIcon className="w-3 h-3" />
          </button>
          {showAspect && (
            <div className="absolute top-full right-0 mt-1 bg-paper border border-slate/20 rounded-lg shadow-lg z-50 w-44 py-1">
              {ASPECT_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => { onSetCanvasSize(p.width, p.height); setShowAspect(false); }}
                  className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate/10 ${
                    currentPreset?.label === p.label ? "bg-plum/10 text-plum" : "text-ink"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Canvas — with text controls floating above */}
      <div className="flex-1 min-h-0 relative">
        {selectedLayer?.type === "text" && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10">
            <CanvasTextControls
              layer={selectedLayer}
              onStyleChange={(partial) => onStyleChange(selectedLayerId, partial)}
              brandFonts={brandFonts}
            />
          </div>
        )}
        <CanvasStage
          stageRef={stageRef}
          layers={layers}
          canvasSize={canvasSize}
          selectedLayerId={selectedLayerId}
          onSelectLayer={onSelectLayer}
          onTransformLayer={onTransformLayer}
          onTextChange={onTextChange}
          toolMode={toolMode}
          onAddText={onAddText}
          onDropImage={onDropImage}
          canvasRegionRef={canvasRegionRef}
        />
      </div>
    </div>
  );
}
