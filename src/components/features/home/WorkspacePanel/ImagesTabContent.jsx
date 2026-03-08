"use client";

import WorkspaceImageActions from "./WorkspaceImageActions";

function startDrag(e, img) {
  e.dataTransfer.setData("application/json", JSON.stringify({ id: img.id, url: img.url, name: img.name, source: "workspace" }));
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("text/plain", img.name || "Image");
}

export default function ImagesTabContent({ images, focusedImage, focusedId, onFocusImage, getDisplayName, onSelectImageForChat, onDeleteImage, onSaveToAssets, isOriginalAsset }) {
  return (
    <div className="flex flex-col h-full min-h-0">
      {focusedImage && (
        <div className="flex-1 min-h-[260px] min-w-0 flex flex-col items-center justify-center px-4 pt-4 pb-5 relative">
          <div className="relative max-w-full max-h-full flex items-center justify-center">
            <img
              src={focusedImage.url}
              alt={getDisplayName(focusedImage)}
              className="max-w-full max-h-full object-contain rounded-lg cursor-grab active:cursor-grabbing"
              draggable
              onDragStart={(e) => startDrag(e, focusedImage)}
            />
            <WorkspaceImageActions
              image={focusedImage}
              onDelete={onDeleteImage}
              onSave={onSaveToAssets}
              isSaved={!!focusedImage.savedToAssets || isOriginalAsset?.(focusedImage)}
            />
          </div>
          <p className="text-sm text-ink/80 font-medium text-center mt-2 line-clamp-2 shrink-0">
            {getDisplayName(focusedImage)}
          </p>
        </div>
      )}

      {images.length > 0 && (
        <div className="shrink-0 border-t border-slate/15 p-3">
          <div className="grid grid-cols-3 gap-2 max-h-[176px] overflow-y-auto">
            {images.map((img) => (
              <button
                key={img.id}
                type="button"
                draggable
                onDragStart={(e) => startDrag(e, img)}
                onClick={() => {
                  onFocusImage(img.id);
                }}
                className="flex flex-col items-center gap-1 transition-colors cursor-grab active:cursor-grabbing"
              >
                <div
                  className={`w-full aspect-square rounded-lg overflow-hidden transition-all ${
                    focusedId === img.id
                      ? "ring-2 ring-plum opacity-100"
                      : "opacity-70 hover:opacity-100"
                  }`}
                >
                  <img src={img.url} alt={getDisplayName(img)} className="w-full h-full object-cover" />
                </div>
                <span className="text-[10px] text-ink/70 font-medium text-center line-clamp-1 w-full">
                  {getDisplayName(img)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
