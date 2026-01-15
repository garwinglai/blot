"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui";
import { SparklesIcon, PaintBrushIcon, ClockIcon } from "@heroicons/react/24/outline";
import EditSuggestions from "./EditSuggestions";

/**
 * Generate a mask image from brush strokes
 */
function generateMaskFromLines(lines, width, height) {
  // Create a canvas to draw the mask
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // Fill with black (areas to keep)
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);

  // Draw white strokes (areas to edit)
  ctx.strokeStyle = "#ffffff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const line of lines) {
    ctx.lineWidth = line.brushSize;
    ctx.beginPath();
    const points = line.points;
    if (points.length >= 2) {
      ctx.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) {
        ctx.lineTo(points[i], points[i + 1]);
      }
    }
    ctx.stroke();
  }

  return canvas.toDataURL("image/png");
}

/**
 * Panel for AI-powered layer editing
 * Supports both layer-based and brush-based (inpainting) editing
 */
export default function AIEditPanel({
  selectedLayer,
  adId,
  onEditComplete,
  disabled,
  brushMode,
  hasMask,
  maskLines,
  canvasWidth,
  canvasHeight,
  onClearMask,
}) {
  const [prompt, setPrompt] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [error, setError] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const timerRef = useRef(null);

  // Timer for elapsed time during editing
  useEffect(() => {
    if (isEditing) {
      setElapsedTime(0);
      timerRef.current = setInterval(() => {
        setElapsedTime((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [isEditing]);

  // Handle inpainting with mask
  const handleInpaint = useCallback(async () => {
    if (!prompt.trim()) {
      setError("Please enter a prompt describing what you want to change");
      return;
    }
    if (!maskLines?.length) {
      setError("Please paint a selection on the canvas first");
      return;
    }

    setIsEditing(true);
    setError(null);

    try {
      // Generate mask image from brush strokes
      const maskDataUrl = generateMaskFromLines(maskLines, canvasWidth, canvasHeight);

      const response = await fetch("/api/ads/inpaint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adId,
          layerId: selectedLayer?.id,
          prompt: prompt.trim(),
          maskDataUrl,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to apply edit");
      }

      setPrompt("");
      onClearMask?.();
      onEditComplete?.({ imageUrl: data.imageUrl });
    } catch (err) {
      setError(err.message);
    } finally {
      setIsEditing(false);
    }
  }, [prompt, maskLines, canvasWidth, canvasHeight, adId, selectedLayer, onClearMask, onEditComplete]);

  // Handle layer-based editing
  const handleLayerEdit = async () => {
    if (!prompt.trim() || !selectedLayer) return;

    setIsEditing(true);
    setError(null);

    try {
      const response = await fetch("/api/ads/edit-layer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          layerId: selectedLayer.id,
          adId,
          prompt: prompt.trim(),
          editType: "transform",
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to edit layer");
      }

      setPrompt("");
      onEditComplete?.(data.layer);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsEditing(false);
    }
  };

  const handleSuggestionSelect = (suggestionPrompt) => {
    setPrompt(suggestionPrompt);
  };

  // Brush mode UI - for inpainting
  if (brushMode || hasMask) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-ink">
          <PaintBrushIcon className="w-4 h-4 text-violet" />
          AI Inpaint
        </div>

        {!hasMask ? (
          <div className="p-3 bg-violet/5 border border-violet/20 rounded-lg">
            <p className="text-sm text-slate">
              Paint on the canvas to select areas you want to edit.
            </p>
            <p className="text-xs text-slate/70 mt-1">
              The painted areas will be regenerated based on your prompt.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="p-2 bg-violet/10 border border-violet/30 rounded-lg flex items-center gap-2">
              <div className="w-2 h-2 bg-violet rounded-full animate-pulse" />
              <span className="text-xs text-violet">Selection ready</span>
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="What should this area become? (e.g., 'a red sports car' or 'remove this object')"
              disabled={isEditing || disabled}
              className="w-full px-3 py-2 text-sm rounded-lg border border-silver/30 focus:border-violet focus:ring-1 focus:ring-violet/20 resize-none disabled:opacity-50"
              rows={3}
            />

            <Button
              variant="primary"
              onClick={handleInpaint}
              disabled={!prompt.trim() || isEditing || disabled}
              className="w-full bg-violet hover:bg-violet/90"
              size="sm"
            >
              {isEditing ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="animate-spin w-4 h-4 border-2 border-white/30 border-t-white rounded-full" />
                  <span>Generating... {elapsedTime}s</span>
                </span>
              ) : (
                "Apply to Selection"
              )}
            </Button>

            {/* Estimated time hint during editing */}
            {isEditing && (
              <div className="flex items-center justify-center gap-1 text-xs text-slate/70">
                <ClockIcon className="w-3 h-3" />
                <span>Usually takes 20-40 seconds</span>
              </div>
            )}
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="p-2 bg-red-50 text-red-600 rounded-lg text-xs">
            {error}
          </div>
        )}

        {/* Quick Suggestions for Inpaint */}
        {hasMask && (
          <div className="pt-2 border-t border-silver/20">
            <p className="text-xs text-slate mb-2">Quick edits:</p>
            <div className="flex flex-wrap gap-1">
              {["Remove this", "Change to blue", "Make it bigger", "Add flowers"].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => setPrompt(suggestion)}
                  disabled={isEditing || disabled}
                  className="px-2 py-1 text-xs bg-silver/10 hover:bg-silver/20 rounded border border-silver/30 transition-colors disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Select mode UI - for layer editing
  if (!selectedLayer) {
    return (
      <div className="p-4 text-center text-slate text-sm">
        <p>Select a layer or use Brush mode to edit with AI</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm font-medium text-ink">
        <SparklesIcon className="w-4 h-4 text-azure" />
        AI Edit: {selectedLayer.name}
      </div>

      {/* Prompt Input */}
      <div className="space-y-2">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Describe how to modify this layer..."
          disabled={isEditing || disabled}
          className="w-full px-3 py-2 text-sm rounded-lg border border-silver/30 focus:border-azure focus:ring-1 focus:ring-azure/20 resize-none disabled:opacity-50"
          rows={3}
        />

        <Button
          variant="primary"
          onClick={handleLayerEdit}
          disabled={!prompt.trim() || isEditing || disabled}
          className="w-full"
          size="sm"
        >
          {isEditing ? "Applying..." : "Apply Edit"}
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="p-2 bg-red-50 text-red-600 rounded-lg text-xs">
          {error}
        </div>
      )}

      {/* Quick Suggestions */}
      <div className="pt-2 border-t border-silver/20">
        <p className="text-xs text-slate mb-2">Quick edits:</p>
        <EditSuggestions
          onSelect={handleSuggestionSelect}
          disabled={isEditing || disabled}
        />
      </div>
    </div>
  );
}
