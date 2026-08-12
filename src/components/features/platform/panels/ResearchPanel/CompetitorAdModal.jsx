"use client";

import { useRef } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon } from "@heroicons/react/24/solid";
import Modal from "@/components/ui/Modal/Modal";
import { BrandLogo, PlatformLinks, StatusLine } from "./adShared";
import { useMediaSrc } from "./media";
import ResearchVideo from "./ResearchVideo";

/**
 * Full-size view of a competitor ad. Plays the video when there is one, shows
 * the complete primary text (no clamp), and lets the user favorite from here.
 * Opened from a CompetitorAdCard click in the Research panel.
 */
export default function CompetitorAdModal({ ad, isOpen, onClose, saved, saving = false, onToggleSave }) {
  const copyRef = useRef(null);
  const cover = useMediaSrc(ad?.creative_image_url);
  const video = useMediaSrc(ad?.creative_video_url);

  // Route wheel scrolling from anywhere in the modal to the copy region, so the
  // user doesn't have to hover the text itself to read past the fold.
  const handleWheel = (e) => {
    const el = copyRef.current;
    if (!el || el.scrollHeight <= el.clientHeight) return;
    if (el.contains(e.target)) return; // already over the copy — let it scroll natively
    el.scrollTop += e.deltaY;
  };

  if (!ad) return null;

  const headline = ad.ad_creative_link_titles?.[0];
  const primary = ad.ad_creative_bodies?.[0];
  const description = ad.ad_creative_link_descriptions?.[0];
  const platforms = ad.publisher_platforms || [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} showCloseButton maxWidth="max-w-2xl">
      {/* Fixed creative + footer, only the copy scrolls. Definite max-h on the
          column lets the middle region (flex-1 min-h-0) own the overflow. */}
      <div className="flex flex-col gap-4 h-[80vh]" onWheel={handleWheel}>
        {/* Creative — half the modal height, reserved up front (definite box, not
            content-sized). object-contain + max-w/h-full fits any aspect ratio
            without cropping; the bg letterboxes when the ad isn't 2:1-ish. */}
        <div className="shrink-0 h-1/2 rounded-lg overflow-hidden bg-slate/8 flex items-center justify-center">
          {ad.creative_video_url ? (
            // Always render the player (with the poster frame) for video ads, so
            // playback + the fullscreen button are always offered. fbcdn video
            // urls are flaky; degrading to a static image dropped the button.
            <ResearchVideo
              src={video.src}
              poster={cover.src || undefined}
              onError={video.onError}
              className="mx-auto max-w-full max-h-full object-contain"
            />
          ) : cover.src && !cover.failed ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={cover.src}
              alt={`${ad.page_name || "Brand"} ad creative`}
              onError={cover.onError}
              className="mx-auto max-w-full max-h-full object-contain"
            />
          ) : (
            <div className="w-40 mx-auto">
              <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />
            </div>
          )}
        </div>

        {/* Brand + status + favorite (fixed, so Save stays reachable) */}
        <div className="shrink-0 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-semibold text-ink truncate">{ad.page_name || "Unknown brand"}</p>
            <StatusLine ad={ad} />
          </div>
          <button
            type="button"
            onClick={onToggleSave}
            disabled={saving}
            aria-busy={saving || undefined}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate/15 text-sm font-medium text-ink hover:bg-slate/5 active:bg-slate/10 disabled:hover:bg-transparent transition-colors"
          >
            {/* Same real wait as the grid card: fetch from Meta's CDN, copy into
                our bucket, mirror into the asset library. */}
            {saving
              ? <><div className="w-4 h-4 border border-silver border-t-plum rounded-full animate-spin" /> Saving</>
              : saved
                ? <><BookmarkSolidIcon className="w-4 h-4" /> Saved</>
                : <><BookmarkIcon className="w-4 h-4" /> Save</>}
          </button>
        </div>

        {/* Copy — the only scrolling region. min-h-0 lets it shrink so the
            overflow lands here and not on the whole modal. Full text, no clamp,
            line breaks preserved. */}
        <div ref={copyRef} className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3">
          {headline && <p className="text-sm font-semibold text-ink leading-snug">{headline}</p>}
          {primary && <p className="text-sm text-slate leading-relaxed whitespace-pre-line">{primary}</p>}
          {description && <p className="text-xs text-slate/65 leading-relaxed">{description}</p>}
        </div>

        {/* Platforms + CTA + open on Meta (fixed footer) */}
        <div className="shrink-0 flex items-center justify-between gap-3 pt-3 border-t border-silver/30">
          <div className="flex items-center gap-3 min-w-0 text-slate/65">
            <PlatformLinks ad={ad} platforms={platforms} className="gap-2" />
            {ad.cta_text && (
              <span className="text-xs px-2 py-0.5 rounded border border-slate/15 text-slate shrink-0">
                {ad.cta_text}
              </span>
            )}
          </div>
          {ad.ad_snapshot_url && (
            <a
              href={ad.ad_snapshot_url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 inline-flex items-center gap-1 text-sm text-slate hover:text-ink transition-colors"
            >
              Open on Meta
              <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>
    </Modal>
  );
}
