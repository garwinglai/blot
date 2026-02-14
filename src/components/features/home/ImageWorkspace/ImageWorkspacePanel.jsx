"use client";

import { useMemo } from "react";
import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";

export default function ImageWorkspacePanel({ assets = [] }) {
  const { displayImages, focusedImage, focusImage } = useImageWorkspace();

  const assetNameById = useMemo(
    () => Object.fromEntries((assets || []).map((a) => [a.id, a.name])),
    [assets]
  );

  const getDisplayName = (img) => assetNameById[img.id] ?? img.name;

  if (displayImages.length === 0) return null;

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-silver/10 rounded-xl overflow-hidden">
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        {focusedImage ? (
          <img
            src={focusedImage.url}
            alt={getDisplayName(focusedImage)}
            className="max-w-full max-h-full object-contain rounded-lg shadow-md"
          />
        ) : (
          <p className="text-sm text-slate/70">Select an image</p>
        )}
      </div>
      <div className="shrink-0 flex gap-3 p-3 overflow-x-auto border-t border-slate/20 bg-paper/50">
        {displayImages.map((img) => (
          <button
            key={img.id}
            type="button"
            onClick={() => focusImage(img.id)}
            className="shrink-0 flex flex-col items-center gap-1 transition-colors"
          >
            <div
              className={`w-20 h-20 rounded-lg overflow-hidden transition-all ${
                focusedImage?.id === img.id
                  ? "border-2 border-plum opacity-100"
                  : "border-2 border-transparent opacity-80 hover:opacity-100"
              }`}
            >
              <img src={img.url} alt={getDisplayName(img)} className="w-full h-full object-cover" />
            </div>
            <span className="text-xs text-ink font-medium text-center line-clamp-2 max-w-20">
              {getDisplayName(img)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
