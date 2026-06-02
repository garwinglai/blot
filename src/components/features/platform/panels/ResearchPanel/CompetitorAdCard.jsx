"use client";

import { ArrowTopRightOnSquareIcon, BookmarkIcon, Square2StackIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import Tooltip from "@/components/ui/Tooltip";
import { BrandLogo, PlatformLinks, StatusLine } from "./adShared";
import { useMediaSrc, researchDragData } from "./media";

function CreativeMedia({ ad }) {
  // The real ad creative (image, or a video's poster frame). Direct CDN url
  // first, our proxy on error (defeats ad blockers), then the brand logo if
  // both fail — fbcdn urls are signed and expire, so a saved ad may 404 later.
  const { src, onError, failed } = useMediaSrc(ad.creative_image_url);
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
        onError={onError}
        className="absolute inset-0 w-full h-full object-cover bg-slate/8"
      />
      {ad.creative_video_url && (
        <PlayCircleIcon className="absolute inset-0 m-auto w-10 h-10 text-paper/90 drop-shadow" />
      )}
    </div>
  );
}

export default function CompetitorAdCard({ ad, saved, onSave, onUnsave, onOpen }) {
  const headline = ad.ad_creative_link_titles?.[0];
  const primary = ad.ad_creative_bodies?.[0];
  const platforms = ad.publisher_platforms || [];

  const toggleSave = (e) => {
    e.stopPropagation(); // don't open the detail modal when (un)saving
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
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); }
      }}
      draggable={!!ad.creative_image_url}
      onDragStart={onDragStart}
      role="button"
      tabIndex={0}
      aria-label={`View ${ad.page_name || "ad"} details`}
      className="bg-paper border border-slate/15 rounded-lg overflow-hidden flex flex-col cursor-pointer hover:border-slate/35 focus:outline-none focus:ring-2 focus:ring-slate/30 transition-colors"
    >
      <CreativeMedia ad={ad} />

      <div className="flex flex-col gap-2 p-3 flex-1 min-h-0">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink truncate">{ad.page_name || "Unknown brand"}</p>
            <StatusLine ad={ad} />
          </div>
          <button
            type="button"
            onClick={toggleSave}
            className="shrink-0 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
            aria-label={saved ? "Remove from saved" : "Save ad"}
          >
            {saved
              ? <BookmarkSolidIcon className="w-4 h-4 text-ink" />
              : <BookmarkIcon className="w-4 h-4" />}
          </button>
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
