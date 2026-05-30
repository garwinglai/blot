"use client";

import { useState } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";

const PAGE_PICTURE_VERSION = "v25.0";

function formatRunningSince(startTime) {
  if (!startTime) return null;
  const start = new Date(startTime);
  const days = Math.floor((Date.now() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (days < 1) return "Running today";
  if (days < 30) return `Running ${days}d`;
  if (days < 365) return `Running ${Math.floor(days / 30)}mo`;
  return `Running ${(days / 365).toFixed(1)}y`;
}

function BrandLogo({ pageId, pageName }) {
  // Graph endpoint serves the page's profile photo without auth — returns a
  // 302 to the actual fbcdn URL. Reliable + free. Ad creative images aren't
  // in the API surface; the snapshot link below the card opens the real ad.
  const [errored, setErrored] = useState(false);
  const initials = (pageName || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  if (!pageId || errored) {
    return (
      <div className="aspect-square w-full flex items-center justify-center bg-slate/8 text-slate/65 text-2xl font-semibold">
        {initials}
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={`https://graph.facebook.com/${PAGE_PICTURE_VERSION}/${pageId}/picture?type=large`}
      alt={`${pageName || "Brand"} logo`}
      loading="lazy"
      onError={() => setErrored(true)}
      className="aspect-square w-full object-cover bg-slate/8"
    />
  );
}

export default function CompetitorAdCard({ ad, saved, onSave, onUnsave }) {
  const headline = ad.ad_creative_link_titles?.[0];
  const primary = ad.ad_creative_bodies?.[0];
  const running = formatRunningSince(ad.ad_delivery_start_time);
  const platforms = ad.publisher_platforms || [];

  return (
    <article className="bg-paper border border-slate/15 rounded-lg overflow-hidden flex flex-col">
      <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />

      <div className="flex flex-col gap-2 p-3 flex-1 min-h-0">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink truncate">{ad.page_name || "Unknown brand"}</p>
            {running && <p className="text-xs text-slate/65">{running}</p>}
          </div>
          <button
            type="button"
            onClick={saved ? onUnsave : onSave}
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

        <footer className="mt-auto flex items-center justify-between gap-2 pt-1">
          <div className="flex gap-1 flex-wrap min-w-0">
            {platforms.slice(0, 2).map((p) => (
              <span
                key={p}
                className="text-[10px] uppercase tracking-wide text-slate/65 bg-slate/8 rounded px-1.5 py-0.5"
              >
                {p}
              </span>
            ))}
          </div>
          {ad.ad_snapshot_url && (
            <a
              href={ad.ad_snapshot_url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-1 text-xs text-slate hover:text-ink transition-colors"
              aria-label="View on Meta"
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
