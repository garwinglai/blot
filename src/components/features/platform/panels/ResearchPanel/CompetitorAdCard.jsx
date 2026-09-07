"use client";

import { useCallback, useRef, useState } from "react";
import { ArrowTopRightOnSquareIcon, BookmarkIcon, TrashIcon } from "@heroicons/react/24/outline";
import { BookmarkIcon as BookmarkSolidIcon, PlayCircleIcon } from "@heroicons/react/24/solid";
import { BrandLogo, StatusLine } from "./adShared";
import { useMediaSrc, cardImageUrl, researchDragData } from "./media";

/**
 * Ratios past these are a broken asset, not a format. Meta's own range runs from
 * 9:16 stories (0.5625) to 1.91:1 link ads, so anything outside is clamped
 * rather than trusted — one 1×4000px tracking pixel would otherwise draw a card
 * three screens tall and push everything under it out of the column.
 */
const MIN_RATIO = 0.5;
const MAX_RATIO = 2;

function CreativeMedia({ ad }) {
  // The real ad creative (image, or a video's poster frame), at card size —
  // cardImageUrl picks the resized copy so the grid isn't downloading full-res
  // originals to fill 250px cards. Direct CDN url first, our proxy on error
  // (defeats ad blockers), then the brand logo if both fail — fbcdn urls are
  // signed and expire, so a saved ad may 404 later.
  const { src, onError, failed } = useMediaSrc(cardImageUrl(ad));

  /**
   * ⚠️ THE SHAPE IS MEASURED FROM THE IMAGE, BECAUSE NOTHING SENDS IT. The
   * provider's ad payload carries urls and no dimensions, so the only honest
   * source for "is this 1:1, 4:5 or 16:9" is the decoded image itself. Every ad
   * has one, including a saved ad rehosted into our own bucket, which is why
   * this beats trusting a field that may or may not arrive.
   *
   * ⚠️ MEASURED THROUGH A REF CALLBACK AS WELL AS onLoad. A cached image can be
   * complete before React attaches the handler, and onLoad never fires for it —
   * so scrolling back up a column would leave already-seen cards stuck at the
   * placeholder square. The ref runs on mount and reads naturalWidth directly.
   */
  const [ratio, setRatio] = useState(null);
  const measure = useCallback((el) => {
    if (!el?.naturalWidth || !el.naturalHeight) return;
    const raw = el.naturalWidth / el.naturalHeight;
    setRatio(Math.min(MAX_RATIO, Math.max(MIN_RATIO, raw)));
  }, []);

  if (!src || failed) {
    return <BrandLogo pageId={ad.page_id} pageName={ad.page_name} />;
  }
  return (
    // Square until the bytes land. A placeholder is unavoidable — the shape is
    // not knowable before the decode — and 1:1 is the shape most Meta ads
    // actually are, so it is the guess that moves the fewest cards on arrival.
    <div className="relative w-full" style={{ aspectRatio: ratio ?? 1 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={measure}
        src={src}
        alt={`${ad.page_name || "Brand"} ad creative`}
        loading="lazy"
        decoding="async"
        onLoad={(e) => measure(e.currentTarget)}
        onError={onError}
        className="absolute inset-0 w-full h-full object-cover bg-slate/8"
      />
      {ad.creative_video_url && (
        <PlayCircleIcon className="absolute inset-0 m-auto w-10 h-10 text-paper/90 drop-shadow" />
      )}
    </div>
  );
}

/**
 * One competitor ad: the creative, and the four things you can do about it.
 *
 * ⚠️ THE CARD IS THE CREATIVE NOW. It used to carry the headline, the primary
 * text, platform glyphs and a variations count under every thumbnail — four
 * lines of copy per card, on a wall whose whole job is letting someone SCAN
 * creative. The copy is one click away on Meta (View), and the ad itself is the
 * thing being judged. What survived is what a reader acts on: save it, open it,
 * how long it has run, and who ran it.
 *
 * ⚠️ CLICKING THE CARD SENDS IT TO CHAT, IT DOES NOT OPEN A DETAIL VIEW. The
 * question this panel exists to answer is "make me one of these", so the click
 * does that: the creative is attached to the composer as a reference and the ask
 * is written out with the product picker already open. Dragging it there still
 * works and lands in the same place — see useChatInputDrop.
 *
 * @param {function} [onDelete] — Saved library only. When passed, the card shows
 *   a hover delete button over the creative and HIDES the bookmark: in the saved
 *   grid both would do the same thing, and one clear action per card beats two.
 * @param {function} [onSearchBrand] — hand the WHOLE ad up, not just the name:
 *   an advertiser is read by page id, and searching their name as a keyword
 *   returns whoever else mentions them. Absent in the saved grid, where there is
 *   no search to run.
 */
export default function CompetitorAdCard({
  ad, saved, saving = false, onSave, onUnsave, onOpen, onDelete, onSearchBrand,
}) {
  const toggleSave = (e) => {
    e.stopPropagation(); // don't send the ad to chat when (un)saving
    if (saving) return;  // one round-trip at a time; the icon is showing why
    saved ? onUnsave() : onSave();
  };

  // Drag the card into chat to attach its creative as a reference image.
  const onDragStart = (e) => {
    if (!ad.creative_image_url) return;
    e.dataTransfer.setData("application/json", researchDragData(ad.id, ad.creative_image_url, ad.page_name));
    e.dataTransfer.setData("text/plain", ad.page_name || "reference");
    e.dataTransfer.effectAllowed = "copy";
  };

  /**
   * ⚠️ THE CREATIVE'S RECT GOES UP WITH THE CLICK, measured at the moment of the
   * click rather than looked up later. It is where the fly-to-chat animation
   * starts from, and the wall is a live masonry over lazily decoding images — a
   * rect read one tick later can belong to a card that has since moved.
   */
  const mediaRef = useRef(null);
  const open = () => onOpen?.(mediaRef.current?.getBoundingClientRect() || null);

  return (
    <article
      onClick={open}
      onKeyDown={(e) => {
        // Only the card itself sends to chat. Without this, activating a nested
        // control (delete, bookmark, brand, View) by keyboard bubbles up here and
        // fires the copy flow on top of whatever that control just did.
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
      }}
      draggable={!!ad.creative_image_url}
      onDragStart={onDragStart}
      role="button"
      tabIndex={0}
      aria-label={`Copy ${ad.page_name || "this ad"} for my product`}
      /* ⚠️ THE HOVER HAS TO READ AS "THIS DOES SOMETHING", NOT AS A HIGHLIGHT. A
         border going one shade darker is invisible next to a full-colour ad, so
         the card lifts, rings, and shows what the click is FOR. Nothing here
         moves the card's footprint: the ring is inset and the lift is a
         transform, so a wall of these cannot reflow the masonry on hover. */
      className="group relative bg-paper border border-slate/15 rounded-lg overflow-hidden flex flex-col cursor-pointer transition-all duration-150 hover:-translate-y-0.5 hover:border-plum/40 hover:shadow-lg hover:shadow-ink/10 focus:outline-none focus:ring-2 focus:ring-plum/40"
    >
      <div className="relative" ref={mediaRef}>
        <CreativeMedia ad={ad} />
        {/* ⚠️ THE LABEL IS THE AFFORDANCE. Everything else on this card opens
            something else — the bookmark saves, the brand searches, View leaves
            for Meta — so the creative itself needs to say what ITS click does, or
            the primary action is the one thing on the card with no name. Hidden
            from assistive tech: the article's own aria-label already says it, and
            pointer-events-none keeps it from swallowing the click it advertises. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-ink/70 via-ink/10 to-transparent p-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100"
        >
          <span className="rounded-full bg-paper px-3 py-1.5 text-xs font-medium text-ink shadow-sm">
            Copy this ad
          </span>
        </div>
      </div>

      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="absolute top-2 right-2 p-1.5 rounded-md bg-paper/90 text-slate opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-apricot hover:bg-paper shadow-sm transition"
          aria-label={`Delete saved ad from ${ad.page_name || "this brand"}`}
        >
          <TrashIcon className="w-4 h-4" />
        </button>
      )}

      <div className="flex flex-col gap-1 p-2.5">
        <div className="flex items-center justify-between gap-2">
          {/* ⚠️ THE BRAND NAME IS A SEARCH, WHICH IS WHY IT IS A BUTTON. One good
              ad from an advertiser is a reason to look at the rest of what they
              run, and the alternative was retyping the name into the box above.
              Falls back to plain text in the saved grid, where nothing searches. */}
          {onSearchBrand ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onSearchBrand(ad); }}
              className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-ink hover:underline"
              title={`Search ads from ${ad.page_name || "this brand"}`}
            >
              {ad.page_name || "Unknown brand"}
            </button>
          ) : (
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
              {ad.page_name || "Unknown brand"}
            </p>
          )}

          {!onDelete && (
            <button
              type="button"
              onClick={toggleSave}
              disabled={saving}
              className="shrink-0 p-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:hover:bg-transparent"
              aria-label={saving ? "Saving" : saved ? "Remove from saved" : "Save ad"}
              aria-busy={saving || undefined}
            >
              {/* Saving covers a real wait: the bytes are fetched from Meta's CDN,
                  copied into our bucket, and mirrored into My creatives. The icon
                  used to flip instantly and the confirmation arrived later, so the
                  card claimed "done" while the work was still running. */}
              {saving
                ? <div className="w-4 h-4 border border-silver border-t-plum rounded-full animate-spin" />
                : saved
                  ? <BookmarkSolidIcon className="w-4 h-4 text-ink" />
                  : <BookmarkIcon className="w-4 h-4" />}
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-slate">
          <StatusLine ad={ad} />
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
        </div>
      </div>
    </article>
  );
}
