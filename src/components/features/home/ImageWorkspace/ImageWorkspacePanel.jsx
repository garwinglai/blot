"use client";

import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";

export default function ImageWorkspacePanel() {
  const { displayImages, focusedImage, focusImage } = useImageWorkspace();

  if (displayImages.length === 0) return null;

  return (
    <div className="flex-1 min-w-0 flex flex-col bg-silver/10 rounded-xl overflow-hidden">
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        {focusedImage ? (
          <img
            src={focusedImage.url}
            alt={focusedImage.name}
            className="max-w-full max-h-full object-contain rounded-lg shadow-md"
          />
        ) : (
          <p className="text-sm text-slate/70">Select an image</p>
        )}
      </div>
      <div className="shrink-0 flex gap-2 p-3 overflow-x-auto border-t border-slate/20 bg-paper/50">
        {displayImages.map((img) => (
          <button
            key={img.id}
            type="button"
            onClick={() => focusImage(img.id)}
            className={`shrink-0 w-14 h-14 rounded-lg overflow-hidden border-2 transition-colors ${
              focusedImage?.id === img.id ? "border-plum ring-2 ring-plum/30" : "border-slate/20 hover:border-slate/40"
            }`}
          >
            <img src={img.url} alt={img.name} className="w-full h-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  );
}
