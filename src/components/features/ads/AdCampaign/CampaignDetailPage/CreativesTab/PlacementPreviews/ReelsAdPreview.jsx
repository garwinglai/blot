"use client";

import { ctaLabel } from "./ctaLabels";
import { truncateForDisplay } from "./truncateForDisplay";
import PreviewEmptyState from "./PreviewEmptyState";
import PreviewMedia, { hasPreviewableMedia } from "./PreviewMedia";
import MediaSkeleton from "../MediaSkeleton";

/**
 * Reels placement preview — Meta's 9:16 vertical Reels/Instagram Reels
 * format. Distinct from Stories: the UI shows reactions stack on the
 * right, caption on the bottom-left, and a full-width CTA button at the
 * bottom.
 *
 * Layout:
 *   - Full-bleed background image (or empty state)
 *   - Right column: reaction stack (like / comment / share / ⋯)
 *   - Bottom-left: caption (brand name + primary text)
 *   - Bottom: audio attribution + full-width CTA
 */
export default function ReelsAdPreview({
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
      {/* Background */}
      {hasMedia ? (
        <PreviewMedia asset={asset} className={`absolute inset-0 w-full h-full ${objectFit}`} />
      ) : loading ? (
        <div className="absolute inset-0">
          <MediaSkeleton />
        </div>
      ) : (
        <div className="absolute inset-0">
          <PreviewEmptyState aspectRatio="9/16" hint="Reels needs a 9:16 asset" missing={missing} />
        </div>
      )}

      {/* Top + bottom gradients for legibility */}
      <div className="absolute top-0 left-0 right-0 h-16 bg-gradient-to-b from-black/30 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-black/65 to-transparent pointer-events-none" />

      {/* Top header */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
        <p className="text-[11px] font-semibold drop-shadow-md">Reels</p>
        <svg className="w-4 h-4 opacity-90" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 3-6 3z" fill="currentColor" />
        </svg>
      </div>

      {/* Right reaction stack */}
      <div className="absolute right-2.5 bottom-24 flex flex-col items-center gap-3 text-white/95">
        <ReelIcon path="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z" label="12K" />
        <ReelIcon path="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" label="284" />
        <ReelIcon path="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
        <button type="button" aria-label="More" className="opacity-90">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
      </div>

      {/* Bottom caption block (brand + primary text) */}
      <div className="absolute bottom-12 left-3 right-14">
        <div className="flex items-center gap-2 mb-1.5">
          <div className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-white text-[10px] font-medium shrink-0 ring-1 ring-white/30">
            {brand?.avatar_url ? (
              <img src={brand.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover" />
            ) : (
              (brand?.name || "B").slice(0, 1).toUpperCase()
            )}
          </div>
          <p className="text-[11px] font-semibold drop-shadow-md truncate">{brand?.name || "Your Brand"} · Sponsored</p>
        </div>
        {copy?.primary_text && (
          <p className="text-[11px] leading-snug break-words line-clamp-2 drop-shadow-md">
            {captionText}
            {captionTruncated && <span className="opacity-75"> … more</span>}
          </p>
        )}
      </div>

      {/* Bottom CTA bar */}
      {cta && (
        <div className="absolute bottom-2 left-2 right-2">
          <button
            type="button"
            className="w-full bg-white/95 text-black text-[12px] font-semibold py-2 rounded-md shadow-md flex items-center justify-center gap-1"
          >
            {ctaLabel(cta)}
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

// Single reel-stack icon with optional counter label.
function ReelIcon({ path, label }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <svg className="w-5 h-5 drop-shadow-md" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d={path} />
      </svg>
      {label && <span className="text-[9px] font-semibold drop-shadow-md">{label}</span>}
    </div>
  );
}
