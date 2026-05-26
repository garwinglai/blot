"use client";

import { useLayoutEffect, useRef, useState } from "react";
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

  // Hard-truncate the primary text via binary search on a HIDDEN twin
  // element. We deliberately don't measure on the visible <p>: writing
  // textContent on a React-owned node leaves React's stale child
  // references in place, and the next render double-appends the
  // affordance (we saw "… See more … See more" in the wild).
  //
  // The measurer has identical typography + padding to the visible <p>
  // and is absolutely positioned with the same content width, so its
  // scrollHeight after each candidate prefix is what the visible element
  // *would* render at that prefix.
  const measureRef = useRef(null);
  const fullPrimary = copy?.primary_text || "";
  const [{ text, hasMore }, setRendered] = useState({ text: fullPrimary, hasMore: false });
  const [isExpanded, setIsExpanded] = useState(false);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el || !fullPrimary) {
      setRendered({ text: fullPrimary, hasMore: false });
      return;
    }

    el.textContent = fullPrimary;
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 15;
    const maxHeight = lineHeight * 3 + 1; // +1 for sub-pixel rounding

    if (el.scrollHeight <= maxHeight) {
      setRendered({ text: fullPrimary, hasMore: false });
      return;
    }

    // Binary search for the largest prefix that still fits when we tack
    // " … See more" onto the end. We measure with the trailing affordance
    // included so the truncation has room for it on line 3.
    const TAIL = " … See more";
    let low = 0;
    let high = fullPrimary.length;
    while (low < high - 1) {
      const mid = (low + high) >> 1;
      el.textContent = fullPrimary.slice(0, mid).trimEnd() + TAIL;
      if (el.scrollHeight <= maxHeight) low = mid;
      else high = mid;
    }

    // Back up to the previous whitespace so we don't chop a word in half.
    let cut = low;
    while (cut > 0 && /\S/.test(fullPrimary[cut - 1]) && /\S/.test(fullPrimary[cut] || "")) cut--;
    while (cut > 0 && /\s/.test(fullPrimary[cut - 1])) cut--;

    setRendered({ text: fullPrimary.slice(0, cut), hasMore: true });
  }, [fullPrimary, width]);

  return (
    <div
      className="bg-white border border-slate/15 rounded-xl shadow-sm overflow-hidden text-ink"
      style={{ width }}
    >
      {/* Header */}
      <div className="flex items-center gap-1.5 px-2.5 py-1.5">
        <div className="w-6 h-6 rounded-full bg-plum/15 flex items-center justify-center text-plum text-[9px] font-medium shrink-0">
          {brand?.avatar_url ? (
            <img src={brand.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover" />
          ) : (
            (brand?.name || "B").slice(0, 1).toUpperCase()
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold leading-tight truncate">{brand?.name || "Your Brand"}</p>
          <p className="text-[9px] text-slate leading-tight">Sponsored · <span className="inline-block w-1.5 h-1.5 rounded-full bg-slate/40 align-middle ml-0.5" /></p>
        </div>
        <button type="button" className="text-slate p-0.5 -mr-0.5" aria-label="More options">
          <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        </button>
      </div>

      {/* Primary text — actual JS truncation (not CSS clamp). The hidden
          measurer twin sits behind the visible <p> and is only read,
          never user-visible; the React-rendered <p> stays clean.
          The "See more" / "See less" toggle is a real button that
          flips between the truncated and full text inline. */}
      {fullPrimary && (
        <div className="relative">
          <p
            ref={measureRef}
            aria-hidden="true"
            className="text-[11px] px-2.5 pb-1.5 leading-snug break-words"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              visibility: "hidden",
              pointerEvents: "none",
            }}
          />
          <p className="text-[11px] px-2.5 pb-1.5 leading-snug break-words">
            {hasMore && isExpanded ? fullPrimary : text}
            {hasMore && (
              <>
                {" "}
                <button
                  type="button"
                  onClick={() => setIsExpanded((v) => !v)}
                  className="text-slate hover:underline focus:outline-none focus-visible:underline"
                  style={{ display: "inline" }}
                >
                  {isExpanded ? "See less" : "… See more"}
                </button>
              </>
            )}
          </p>
        </div>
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
        <div className="flex items-center gap-2 px-2.5 py-2 bg-slate/5 border-t border-slate/10">
          <div className="flex-1 min-w-0">
            {copy?.headline && (
              <p className="text-[9px] text-slate leading-tight uppercase tracking-wide truncate">
                {brand?.domain || "yourbrand.com"}
              </p>
            )}
            {copy?.headline && (
              <p className="text-[11px] font-semibold leading-tight break-words line-clamp-2 mt-0.5">{copy.headline}</p>
            )}
            {copy?.description && (
              <p className="text-[10px] text-slate leading-tight break-words line-clamp-1 mt-0.5">{copy.description}</p>
            )}
          </div>
          {cta && (
            <button type="button" className="bg-slate/15 hover:bg-slate/20 text-ink text-[10px] font-semibold px-2 py-1 rounded-md whitespace-nowrap shrink-0">
              {ctaLabel(cta)}
            </button>
          )}
        </div>
      )}

      {/* Reactions */}
      <div className="flex items-center gap-3 px-2.5 py-1.5 text-slate">
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
        <svg className="w-4 h-4 ml-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>
      </div>
    </div>
  );
}
