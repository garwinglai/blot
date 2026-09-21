"use client";

import { ctaLabel } from "./ctaLabels";
import { truncateForDisplay } from "./truncateForDisplay";
import PreviewEmptyState from "./PreviewEmptyState";
import PreviewMedia, { hasPreviewableMedia } from "./PreviewMedia";
import MediaSkeleton from "../MediaSkeleton";

/**
 * Stories placement preview — Meta's full-bleed 9:16 vertical format.
 * Used on Instagram Stories + Facebook Stories.
 *
 * Layout:
 *   - Progress bars at the very top
 *   - Header: avatar + brand name + "Sponsored" + ✕
 *   - Full-bleed image background
 *   - Primary text overlay (bottom, above CTA)
 *   - CTA button (bottom edge, full-width with handle indicator)
 */
export default function StoriesAdPreview({
  asset = null,
  brand = {},
  copy = {},
  cta = "LEARN_MORE",
  fit = "cover",          // "cover" (fill+crop) | "contain" (letterbox in frame)
  width = 220,
  loading = false,        // asset id known, url still resolving
  missing = false,        // asset id known, and the row is GONE — a different nothing
}) {
  const hasMedia = hasPreviewableMedia(asset);
  const objectFit = fit === "contain" ? "object-contain" : "object-cover";
  const { text: captionText, truncated: captionTruncated } = truncateForDisplay("primary_text", copy?.primary_text || "");

  return (
    <div
      className="relative bg-black border border-slate/15 rounded-2xl overflow-hidden text-white shadow-sm"
      style={{ width, aspectRatio: "9/16" }}
    >
      {/* Creative background */}
      {hasMedia ? (
        <PreviewMedia asset={asset} className={`absolute inset-0 w-full h-full ${objectFit}`} />
      ) : loading ? (
        <div className="absolute inset-0">
          <MediaSkeleton />
        </div>
      ) : (
        <div className="absolute inset-0">
          <PreviewEmptyState aspectRatio="9/16" hint="Stories needs a 9:16 asset" missing={missing} />
        </div>
      )}

      {/* Top gradient (so progress + header are readable on bright images) */}
      <div className="absolute top-0 left-0 right-0 h-20 bg-gradient-to-b from-black/45 to-transparent pointer-events-none" />

      {/* Bottom gradient (so caption + CTA are readable) */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-black/55 to-transparent pointer-events-none" />

      {/* Progress bars */}
      <div className="absolute top-2 left-2 right-2 flex gap-1">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`flex-1 h-0.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/40"}`} />
        ))}
      </div>

      {/* Header */}
      <div className="absolute top-5 left-3 right-3 flex items-center gap-2">
        <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-white text-[10px] font-medium shrink-0 ring-1 ring-white/30">
          {brand?.avatar_url ? (
            <img src={brand.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover" />
          ) : (
            (brand?.name || "B").slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold leading-tight truncate">{brand?.name || "Your Brand"}</p>
          <p className="text-[9px] opacity-80 leading-tight">Sponsored</p>
        </div>
        <button type="button" aria-label="Close" className="opacity-90">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M6 18L18 6"/></svg>
        </button>
      </div>

      {/* Caption (primary text) — truncated at Meta's 125-char display
          threshold for the body field. Meta doesn't publish a Stories-
          specific char count and the overlay is space-bound, so we keep a
          2-line visual guard; the "… more" affordance is threshold-driven. */}
      {copy?.primary_text && (
        <div className="absolute bottom-14 left-3 right-3">
          <p className="text-[12px] leading-snug break-words line-clamp-2 drop-shadow-md">
            {captionText}
            {captionTruncated && <span className="opacity-75"> … more</span>}
          </p>
        </div>
      )}

      {/* CTA — Stories use a swipe-up style chip at the bottom */}
      {cta && (
        <div className="absolute bottom-3 left-3 right-3 flex flex-col items-center">
          <svg className="w-5 h-5 mb-1 opacity-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M18 15l-6-6-6 6" />
          </svg>
          <button type="button" className="bg-white/95 text-black text-[12px] font-semibold rounded-full px-5 py-1.5 shadow-md">
            {ctaLabel(cta)}
          </button>
        </div>
      )}
    </div>
  );
}
