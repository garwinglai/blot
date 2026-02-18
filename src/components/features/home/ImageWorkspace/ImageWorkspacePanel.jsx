"use client";

import { useMemo } from "react";
import { useImageWorkspace } from "@/contexts/ImageWorkspaceContext";

export default function ImageWorkspacePanel({ assets = [] }) {
  const { displayImages, focusedImage, focusImage } = useImageWorkspace();

  const { nameById, nameByUrl } = useMemo(() => {
    const list = assets || [];
    return {
      nameById: Object.fromEntries(list.map((a) => [a.id, a.name])),
      nameByUrl: Object.fromEntries(list.filter((a) => a.url).map((a) => [a.url, a.name])),
    };
  }, [assets]);

  const getDisplayName = (img) =>
    nameById[img.id] ?? nameByUrl[img?.url] ?? img?.name ?? "Image";

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full rounded-xl overflow-hidden pb-8">
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="flex flex-col w-full items-center justify-center p-4 min-h-full gap-2">
          {displayImages.length === 0 ? (
            <p className="text-sm text-slate/60">No images</p>
          ) : focusedImage ? (
            <>
              <img
                src={focusedImage.url}
                alt={getDisplayName(focusedImage)}
                className="w-full h-auto object-contain rounded-lg shadow-md"
              />
              <p className="text-sm text-ink/80 font-medium text-center">
                {getDisplayName(focusedImage)}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate/70">Select an image</p>
          )}
        </div>
      </div>
      {displayImages.length > 0 && (
      <div className="shrink-0 flex gap-3 p-3 overflow-x-auto border-t border-slate/20 bg-paper/50">
        {displayImages.map((img) => (
          <button
            key={img.id}
            type="button"
            onClick={() => focusImage(img.id)}
            className="shrink-0 flex flex-col items-center gap-1 transition-colors"
          >
            <div
              className={`w-20 h-20 rounded-lg overflow-hidden transition-all ${focusedImage?.id === img.id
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
      )}
    </div>
  );
}
