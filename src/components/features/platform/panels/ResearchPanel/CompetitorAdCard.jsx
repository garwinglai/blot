"use client";

import { ArrowTopRightOnSquareIcon, BookmarkIcon, Square2StackIcon, TrashIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import Tooltip from "@/components/ui/Tooltip";
import { BrandLogo, PlatformLinks, StatusLine } from "./adShared";
import { useMediaSrc, cardImageUrl, researchDragData } from "./media";

function CreativeMedia({ ad }) {
  // The real ad creative (image, or a video's poster frame), at card size —
  // cardImageUrl picks the resized copy so the grid isn't downloading full-res
  // originals to fill 250px squares. Direct CDN url first, our proxy on error
  // (defeats ad blockers), then the brand logo if both fail — fbcdn urls are
  // signed and expire, so a saved ad may 404 later.
  const { src, onError, failed } = useMediaSrc(cardImageUrl(ad));
  if (!src || failed) {
    return <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />;
  }
  return (
    <div className="relative aspect-square w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`${ad.page_name || "Brand"} ad creative`}
        loading="lazy"
        decoding="async"
        onError={onError}
        className="absolute inset-0 w-full h-full object-cover bg-slate/8"
      />
      {ad.creative_video_url && (
        <PlayCircleIcon className="absolute inset-0 m-auto w-10 h-10 text-paper/90 drop-shadow" />
      )}
    </div>
  );
}

/**
 * @param {function} [onDelete] — Saved library only. When passed, the card shows
 *   a hover delete button over the creative and HIDES the bookmark: in the saved
 *   grid both would do the same thing, and one clear action per card beats two.
 */
export default function CompetitorAdCard({ ad, saved, saving = false, onSave, onUnsave, onOpen, onDelete }) {
  const headline = ad.ad_creative_link_titles?.[0];
  const primary = ad.ad_creative_bodies?.[0];
  const platforms = ad.publisher_platforms || [];

  const toggleSave = (e) => {
    e.stopPropagation(); // don't open the detail modal when (un)saving
    if (saving) return;  // one round-trip at a time; the icon is showing why
    saved ? onUnsave() : onSave();
  };

  // Drag the card into chat to attach its creative as a reference image.
  const onDragStart = (e) => {
    if (!ad.creative_image_url) return;
    e.dataTransfer.setData("application/json", researchDragData(ad.id, ad.creative_image_url, ad.page_name));
    e.dataTransfer.setData("text/plain", ad.page_name || "reference");
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <article
      onClick={onOpen}
      onKeyDown={(e) => {
        // Only the card itself opens the detail view. Without this, activating a
        // nested control (delete, bookmark, View) by keyboard bubbles up here and
        // opens the modal on top of whatever that control just did.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); }
      }}
      draggable={!!ad.creative_image_url}
      onDragStart={onDragStart}
      role="button"
      tabIndex={0}
      aria-label={`View ${ad.page_name || "ad"} details`}
      className="group relative bg-paper border border-slate/15 rounded-lg overflow-hidden flex flex-col cursor-pointer hover:border-slate/35 focus:outline-none focus:ring-2 focus:ring-slate/30 transition-colors"
    >
      <CreativeMedia ad={ad} />

      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation(); // don't open the detail modal
            onDelete();
          }}
          className="absolute top-2 right-2 p-1.5 rounded-md bg-paper/90 text-slate opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-apricot hover:bg-paper shadow-sm transition"
          aria-label={`Delete saved ad from ${ad.page_name || "this brand"}`}
        >
          <TrashIcon className="w-4 h-4" />
        </button>
      )}

      <div className="flex flex-col gap-2 p-3 flex-1 min-h-0">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink truncate">{ad.page_name || "Unknown brand"}</p>
            <StatusLine ad={ad} />
          </div>
          {!onDelete && (
            <button
              type="button"
              onClick={toggleSave}
              disabled={saving}
              className="shrink-0 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:hover:bg-transparent"
              aria-label={saving ? "Saving" : saved ? "Remove from saved" : "Save ad"}
              aria-busy={saving || undefined}
            >
              {/* Saving covers a real wait: the bytes are fetched from Meta's CDN,
                  copied into our bucket, and mirrored into the asset library. The
                  icon used to flip instantly and the confirmation arrived later,
                  so the card claimed "done" while the work was still running.
                  Spinner here, confirmation when it actually lands. */}
              {saving
                ? <div className="w-4 h-4 border border-silver border-t-plum rounded-full animate-spin" />
                : saved
                  ? <BookmarkSolidIcon className="w-4 h-4 text-ink" />
                  : <BookmarkIcon className="w-4 h-4" />}
            </button>
          )}
        </header>

        {headline && (
          <p className="text-sm font-medium text-ink leading-snug line-clamp-2">{headline}</p>
        )}
        {primary && (
          <p className="text-xs text-slate leading-relaxed line-clamp-3">{primary}</p>
        )}

        <footer className="mt-auto flex items-center justify-between gap-2 pt-1 text-slate/65">
          <div className="flex items-center gap-2 min-w-0">
            <div className="shrink-0">
              <PlatformLinks ad={ad} platforms={platforms} limit={3} />
            </div>
            {ad.variations > 1 && (
              <Tooltip
                label={`This advertiser has ${ad.variations} variations of this ad running. The more variations running, the stronger the signal that it's a winning ad.`}
                className="text-xs shrink-0 cursor-default"
              >
                <span className="flex items-center gap-0.5">
                  <Square2StackIcon className="w-3.5 h-3.5" />
                  {ad.variations}
                </span>
              </Tooltip>
            )}
          </div>
          {ad.ad_snapshot_url && (
            <a
              href={ad.ad_snapshot_url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="shrink-0 inline-flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
              aria-label="Open on Meta"
            >
              View
              <ArrowTopRightOnSquareIcon className="w-3 h-3" />
            </a>
          )}
        </footer>
      </div>
    </article>
  );
}
