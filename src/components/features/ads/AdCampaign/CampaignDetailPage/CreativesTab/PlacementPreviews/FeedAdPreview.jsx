"use client";

import { useState } from "react";
import { ctaLabel } from "./ctaLabels";
import { displayDomain } from "./displayDomain";
import { truncateForDisplay } from "./truncateForDisplay";
import PreviewEmptyState from "./PreviewEmptyState";
import PreviewMedia, { hasPreviewableMedia } from "./PreviewMedia";
import MediaSkeleton from "../MediaSkeleton";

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
  destinationUrl = null,  // the ad's landing url — the link row's ONLY source
  cta = "LEARN_MORE",
  aspectRatio = "1/1",    // "1/1" | "4/5" | "9/16" fixed frame, or "auto"
  fit = "cover",          // "cover" (fill+crop) | "contain" (letterbox on gray)
  width = 320,
  loading = false,        // asset id known, url still resolving
  missing = false,        // asset id known, and the row is GONE — a different nothing
}) {
  // "auto": render the image at its NATURAL aspect (no fixed frame, no
  // letterbox) — matches the real feed, where a 1:1 shows square and a 4:5 shows
  // portrait, both edge-to-edge with no top/bottom bars.
  const natural = aspectRatio === "auto";
  const ar = aspectRatio === "4/5" ? "4/5" : aspectRatio === "9/16" ? "9/16" : "1/1";
  const objectFit = fit === "contain" ? "object-contain" : "object-cover";
  const hasMedia = hasPreviewableMedia(asset);
  const domain = displayDomain(destinationUrl);

  // Truncate at Meta's documented display thresholds (125 / 40 / 27 chars),
  // not the preview card's own line wrapping. See truncateForDisplay.js.
  const fullPrimary = copy?.primary_text || "";
  const { text: truncatedPrimary, truncated: primaryTruncated } = truncateForDisplay("primary_text", fullPrimary);
  const { text: headlineText, truncated: headlineTruncated } = truncateForDisplay("headline", copy?.headline || "");
  const { text: descText, truncated: descTruncated } = truncateForDisplay("description", copy?.description || "");
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div
      className="bg-card border border-slate/15 rounded-xl shadow-sm overflow-hidden text-ink"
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

      {/* Primary text — truncated at Meta's 125-char display threshold. The
          "See more" / "See less" toggle flips between the truncated and full
          text inline, mirroring Meta's expandable feed body. */}
      {fullPrimary && (
        <p className="text-[11px] px-2.5 pb-1.5 leading-snug break-words">
          {isExpanded ? fullPrimary : truncatedPrimary}
          {primaryTruncated && (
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
      )}

      {/* Creative — "auto" renders at natural height (no frame, no bars, real
          feed behavior); a fixed ar `contain`-letterboxes a non-matching variant
          on neutral gray so it reads like the real crop instead of resizing. */}
      {hasMedia ? (
        natural ? (
          <PreviewMedia asset={asset} className="block w-full h-auto" natural />
        ) : (
          <div className="bg-slate/10" style={{ aspectRatio: ar }}>
            <PreviewMedia asset={asset} className={`w-full h-full ${objectFit}`} />
          </div>
        )
      ) : loading ? (
        // "auto" has no frame to reserve, so hold a square — the most common ad
        // ratio — and let the real media resize it on arrival.
        <MediaSkeleton aspectRatio={natural ? "1 / 1" : ar} />
      ) : (
        <PreviewEmptyState aspectRatio={ar} hint="Drop a 1:1 or 4:5 asset on this ad" missing={missing} />
      )}

      {/* CTA card */}
      {(copy?.headline || copy?.description || cta) && (
        <div className="flex items-center gap-2 px-2.5 py-2 bg-slate/5 border-t border-slate/10">
          <div className="flex-1 min-w-0">
            {copy?.headline && (
              // The ad's OWN destination, never the brand's domain and never a
              // placeholder — an unset destination has to read as unset so the
              // preview can actually catch a wrong or missing link. See
              // displayDomain.js.
              domain ? (
                <p className="text-[9px] text-slate leading-tight uppercase tracking-wide truncate">
                  {domain}
                </p>
              ) : (
                <p className="text-[9px] text-apricot-deep leading-tight uppercase tracking-wide truncate">
                  Add a destination
                </p>
              )
            )}
            {copy?.headline && (
              <p className="text-[11px] font-semibold leading-tight break-words mt-0.5">
                {headlineText}{headlineTruncated && "…"}
              </p>
            )}
            {copy?.description && (
              <p className="text-[10px] text-slate leading-tight break-words mt-0.5">
                {descText}{descTruncated && "…"}
              </p>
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
