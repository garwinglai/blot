"use client";

import { useState } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon, Square2StackIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import PlatformIcon from "./PlatformIcon";
import { BrandLogo, StatusLine } from "./adShared";

function CreativeMedia({ ad }) {
  // The real ad creative (image, or a video's poster frame). fbcdn URLs are
  // signed and expire, so a saved ad's creative may 404 later — fall back to
  // the brand logo on error rather than showing a broken image.
  const [errored, setErrored] = useState(false);
  if (!ad.creative_image_url || errored) {
    return <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />;
  }
  return (
    <div className="relative aspect-square w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={ad.creative_image_url}
        alt={`${ad.page_name || "Brand"} ad creative`}
        loading="lazy"
        onError={() => setErrored(true)}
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

  return (
    <article
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); }
      }}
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
            <div className="flex items-center gap-1.5 shrink-0">
              {platforms.slice(0, 3).map((p) => (
                <PlatformIcon key={p} platform={p} />
              ))}
            </div>
            {ad.variations > 1 && (
              <span
                className="flex items-center gap-0.5 text-xs shrink-0"
                title={`${ad.variations} versions of this ad running`}
              >
                <Square2StackIcon className="w-3.5 h-3.5" />
                {ad.variations}
              </span>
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
