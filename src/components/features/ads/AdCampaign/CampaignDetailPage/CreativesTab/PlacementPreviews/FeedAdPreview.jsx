"use client";

import { ctaLabel } from "./ctaLabels";
import PreviewEmptyState from "./PreviewEmptyState";

/**
 * Feed placement preview — Meta's mobile Facebook/Instagram feed UI.
 * Supports 1:1 (default) and 4:5 aspect ratios.
 *
 * Layout (top→bottom):
 *   - Header row: avatar + brand name + "Sponsored" + ⋯
 *   - Primary text (above image, truncates beyond a few lines)
 *   - Image (1:1 or 4:5)
 *   - CTA card: headline + description + CTA pill
 *   - Reactions row (like / comment / share icons)
 */
export default function FeedAdPreview({
  asset = null,           // { url, mime_type }
  brand = {},             // { name, avatar_url }
  copy = {},              // { primary_text, headline, description }
  cta = "LEARN_MORE",
  aspectRatio = "1/1",    // "1/1" | "4/5"
  width = 320,
}) {
  const ar = aspectRatio === "4/5" ? "4/5" : "1/1";
  const isImage = asset?.url && !(asset?.mime_type || "").startsWith("video/");

  return (
    <div
      className="bg-white border border-slate/15 rounded-xl shadow-sm overflow-hidden text-ink"
      style={{ width }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2">
        <div className="w-8 h-8 rounded-full bg-plum/15 flex items-center justify-center text-plum text-[11px] font-medium shrink-0">
          {brand?.avatar_url ? (
            <img src={brand.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
          ) : (
            (brand?.name || "B").slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold leading-tight truncate">{brand?.name || "Your Brand"}</p>
          <p className="text-[11px] text-slate leading-tight">Sponsored · <span className="inline-block w-2 h-2 rounded-full bg-slate/40 align-middle ml-0.5" /></p>
        </div>
        <button type="button" className="text-slate p-1 -mr-1" aria-label="More options">
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
      </div>

      {/* Primary text */}
      {copy?.primary_text && (
        <p className="text-[13px] px-3 pb-2 leading-snug whitespace-pre-line line-clamp-4">
          {copy.primary_text}
        </p>
      )}

      {/* Image */}
      {isImage ? (
        <div className="bg-slate/5" style={{ aspectRatio: ar }}>
          <img src={asset.url} alt="" className="w-full h-full object-cover" />
        </div>
      ) : (
        <PreviewEmptyState aspectRatio={ar} hint={asset?.url ? "Video preview not shown" : "Drop a 1:1 or 4:5 asset on this ad"} />
      )}

      {/* CTA card */}
      {(copy?.headline || copy?.description || cta) && (
        <div className="flex items-center gap-3 px-3 py-2.5 bg-slate/5 border-t border-slate/10">
          <div className="flex-1 min-w-0">
            {copy?.headline && (
              <p className="text-[12px] text-slate leading-tight uppercase tracking-wide truncate">
                {brand?.domain || "yourbrand.com"}
              </p>
            )}
            {copy?.headline && (
              <p className="text-[13px] font-semibold leading-tight line-clamp-2 mt-0.5">{copy.headline}</p>
            )}
            {copy?.description && (
              <p className="text-[12px] text-slate leading-tight line-clamp-2 mt-0.5">{copy.description}</p>
            )}
          </div>
          {cta && (
            <button type="button" className="bg-slate/15 hover:bg-slate/20 text-ink text-[12px] font-semibold px-3 py-1.5 rounded-md whitespace-nowrap shrink-0">
              {ctaLabel(cta)}
            </button>
          )}
        </div>
      )}

      {/* Reactions */}
      <div className="flex items-center gap-4 px-3 py-2 text-slate">
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
        <svg className="w-5 h-5 ml-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>
      </div>
    </div>
  );
}
