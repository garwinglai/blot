"use client";

import { useState } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon, Square2StackIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import PlatformIcon from "./PlatformIcon";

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
  // Fallback when the ad has no creative URL (or it 404s): the page's profile
  // photo via the Graph picture endpoint (no auth, 302s to fbcdn).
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

// Status line: how long it has run is the strongest public signal of what's
// working (Meta hides spend/CTR). A live dot separates ads running now from
// ones the advertiser has already retired.
function StatusLine({ ad }) {
  const running = formatRunningSince(ad.ad_delivery_start_time);
  if (ad.is_active === false) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate/65">
        <span className="w-1.5 h-1.5 rounded-full bg-slate/40 shrink-0" />
        Ended
      </p>
    );
  }
  if (!running) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate/65">
      {ad.is_active === true && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
      {running}
    </p>
  );
}

export default function CompetitorAdCard({ ad, saved, onSave, onUnsave }) {
  const headline = ad.ad_creative_link_titles?.[0];
  const primary = ad.ad_creative_bodies?.[0];
  const platforms = ad.publisher_platforms || [];

  return (
    <article className="bg-paper border border-slate/15 rounded-lg overflow-hidden flex flex-col">
      <CreativeMedia ad={ad} />

      <div className="flex flex-col gap-2 p-3 flex-1 min-h-0">
        <header className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink truncate">{ad.page_name || "Unknown brand"}</p>
            <StatusLine ad={ad} />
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
          <div className="flex items-center gap-2 min-w-0 text-slate/65">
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
