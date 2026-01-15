"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { PaintBrushIcon, CursorArrowRaysIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import ZoomControls from "./ZoomControls";
import TransformTools from "./TransformTools";
import AddAssetButton from "./AddAssetButton";
import AddTextButton from "./AddTextButton";

/**
 * Main toolbar for the editor canvas
 */
export default function EditorToolbar({
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  selectedLayer,
  onFlipHorizontal,
  onFlipVertical,
  onDeleteLayer,
  adId,
  onLayerAdded,
  brushMode,
  onBrushModeToggle,
  brushSize,
  onBrushSizeChange,
  hasMask,
  onClearMask,
}) {
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const handleClearClick = () => {
    setShowClearConfirm(true);
  };

  const handleConfirmClear = () => {
    onClearMask?.();
    setShowClearConfirm(false);
  };

  const handleCancelClear = () => {
    setShowClearConfirm(false);
  };

  return (
    <div className="flex items-center justify-between gap-4 p-2 bg-silver/10 rounded-lg">
      <div className="flex items-center gap-2">
        <ZoomControls
          zoom={zoom}
          onZoomIn={onZoomIn}
          onZoomOut={onZoomOut}
          onReset={onZoomReset}
        />

        {/* Mode Toggle */}
        <div className="flex items-center gap-1 border-l border-charcoal/10 pl-2 ml-2">
          <Button
            variant={brushMode ? "outline" : "primary"}
            size="sm"
            onClick={() => onBrushModeToggle(false)}
            className="flex items-center gap-1.5"
            title="Select mode"
          >
            <CursorArrowRaysIcon className="w-4 h-4" />
            <span className="hidden sm:inline">Select</span>
          </Button>
          <Button
            variant={brushMode ? "primary" : "outline"}
            size="sm"
            onClick={() => onBrushModeToggle(true)}
            className="flex items-center gap-1.5"
            title="Brush mode - paint areas to edit with AI"
          >
            <PaintBrushIcon className="w-4 h-4" />
            <span className="hidden sm:inline">Brush</span>
          </Button>
        </div>

        {/* Brush Size (shown in brush mode) */}
        {brushMode && (
          <div className="flex items-center gap-2 border-l border-charcoal/10 pl-2 ml-2">
            <label className="text-xs text-slate">Size:</label>
            <input
              type="range"
              min="10"
              max="100"
              value={brushSize}
              onChange={(e) => onBrushSizeChange(parseInt(e.target.value))}
              className="w-20 h-1.5 bg-silver/30 rounded-lg appearance-none cursor-pointer"
            />
            <span className="text-xs text-slate w-6">{brushSize}</span>
          </div>
        )}

        {/* Clear Mask (shown when mask exists) */}
        {hasMask && !showClearConfirm && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClearClick}
            className="text-red-500 hover:text-red-600"
          >
            Clear Selection
          </Button>
        )}

        {/* Clear Confirmation */}
        {showClearConfirm && (
          <div className="flex items-center gap-2 px-2 py-1 bg-red-50 border border-red-200 rounded-lg">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-500" />
            <span className="text-xs text-red-700">Clear selection?</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleConfirmClear}
              className="text-red-600 hover:bg-red-100 px-2 py-0.5 text-xs"
            >
              Yes
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCancelClear}
              className="text-slate hover:bg-silver/20 px-2 py-0.5 text-xs"
            >
              No
            </Button>
          </div>
        )}

        {/* Add Asset & Text Buttons (in select mode) */}
        {!brushMode && adId && (
          <div className="flex items-center gap-2 border-l border-charcoal/10 pl-2 ml-2">
            <AddAssetButton adId={adId} onLayerAdded={onLayerAdded} />
            <AddTextButton adId={adId} onLayerAdded={onLayerAdded} />
          </div>
        )}
      </div>

      {!brushMode && (
        <TransformTools
          selectedLayer={selectedLayer}
          onFlipHorizontal={onFlipHorizontal}
          onFlipVertical={onFlipVertical}
          onDelete={onDeleteLayer}
          disabled={!selectedLayer}
        />
      )}
    </div>
  );
}
