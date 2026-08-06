"use client";

import { PhotoIcon, TrashIcon, ArrowUpIcon, ArrowDownIcon, ArrowsPointingOutIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import ThumbImage from "./ThumbImage";
import MediaSkeleton from "../../MediaSkeleton";

const THUMB_PX = 76;

/**
 * One carousel card: image thumb + per-card headline/description + reorder/remove.
 *
 * The thumb behaves like the single-image asset field — click to enlarge, hover
 * for the enlarge + edit affordances (edit opens the canvas on THIS card's image).
 * "Change" sits under the thumb and swaps the image through the asset picker.
 */
export default function CarouselCardRow({
  index, card, asset, total, resolving = false,
  onPickImage, onEnlarge, onEdit,
  onHeadline, onDescription, onRemove, onMoveUp, onMoveDown,
}) {
  const isVideo = (asset?.mime_type || "").startsWith("video/");
  const hasImage = Boolean(asset?.url);

  return (
    <div className="flex gap-2.5 p-2 rounded-md border border-slate/20 bg-card">
      <div className="shrink-0 flex flex-col items-center gap-1">
        <div
          className="group relative rounded-md border border-slate/25 overflow-hidden bg-paper"
          style={{ width: THUMB_PX, height: THUMB_PX }}
        >
          {hasImage ? (
            <>
              <button
                type="button"
                onClick={onEnlarge}
                aria-label={`Enlarge card ${index + 1} image`}
                className="block w-full h-full cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-plum/30"
              >
                <ThumbImage src={asset.url} isVideo={isVideo} />
              </button>
              <div className="pointer-events-none absolute inset-0 bg-coal/0 group-hover:bg-coal/45 transition-colors" />
              {/* pointer-events-none on the row so the gaps around the icons fall
                  through to the enlarge button underneath; the icons re-enable it. */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <OverlayBtn label={`Enlarge card ${index + 1} image`} onClick={onEnlarge}>
                  <ArrowsPointingOutIcon className="w-3.5 h-3.5" />
                </OverlayBtn>
                {/* The canvas edits images only, so a video card gets no Edit. */}
                {!isVideo && (
                  <OverlayBtn label={`Edit card ${index + 1} image`} onClick={onEdit}>
                    <PencilSquareIcon className="w-3.5 h-3.5" />
                  </OverlayBtn>
                )}
              </div>
            </>
          ) : resolving ? (
            <MediaSkeleton showIcon={false} />
          ) : (
            <button
              type="button"
              onClick={onPickImage}
              aria-label={`Add card ${index + 1} image`}
              className="w-full h-full flex items-center justify-center text-slate/50 hover:text-plum hover:border-plum/40 transition-colors"
            >
              <PhotoIcon className="w-5 h-5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onPickImage}
          className="text-[10px] font-medium text-plum hover:text-plum/80 transition-colors"
        >
          {hasImage || resolving ? "Change" : "Add image"}
        </button>
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-slate/60">Card {index + 1}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <IconBtn label="Move up" disabled={index === 0} onClick={onMoveUp}><ArrowUpIcon className="w-3 h-3" /></IconBtn>
            <IconBtn label="Move down" disabled={index === total - 1} onClick={onMoveDown}><ArrowDownIcon className="w-3 h-3" /></IconBtn>
            <IconBtn label="Remove card" onClick={onRemove}><TrashIcon className="w-3 h-3" /></IconBtn>
          </div>
        </div>
        <input
          type="text"
          value={card.headline || ""}
          onChange={(e) => onHeadline(e.target.value)}
          maxLength={META_LIMITS.headline.api_max}
          placeholder="Card headline"
          className="w-full text-[12px] px-2.5 py-1.5 rounded-md border border-slate/25 bg-paper text-ink focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
        <input
          type="text"
          value={card.description || ""}
          onChange={(e) => onDescription(e.target.value)}
          placeholder="Description (optional)"
          className="w-full text-[11px] px-2.5 py-1.5 rounded-md border border-slate/25 bg-paper text-slate focus:outline-none focus:ring-2 focus:ring-plum/30"
        />
      </div>
    </div>
  );
}

/** Hover action sitting on top of the thumb (enlarge / edit). */
function OverlayBtn({ label, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="pointer-events-auto inline-flex items-center justify-center rounded-md bg-coal/70 p-1.5 text-white backdrop-blur-sm hover:bg-coal/90 transition-colors focus:outline-none focus:ring-2 focus:ring-white/50"
    >
      {children}
    </button>
  );
}

function IconBtn({ label, onClick, disabled = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="p-1 rounded text-slate/60 hover:text-ink hover:bg-slate/10 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
    >
      {children}
    </button>
  );
}
