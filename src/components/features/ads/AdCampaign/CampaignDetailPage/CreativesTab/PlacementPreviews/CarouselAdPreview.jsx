"use client";

import { useRef } from "react";
import { ctaLabel } from "./ctaLabels";
import { displayDomain } from "./displayDomain";
import { truncateForDisplay } from "./truncateForDisplay";
import PreviewEmptyState from "./PreviewEmptyState";
import PreviewMedia, { hasPreviewableMedia } from "./PreviewMedia";
import MediaSkeleton from "../MediaSkeleton";

/**
 * Feed carousel preview — Meta's swipeable multi-card ad, in either the
 * Facebook or Instagram feed chrome (the two render the cards differently):
 *   - Facebook: a CTA card (headline + CTA button) sits UNDER each card image;
 *     Like/Comment/Share row below.
 *   - Instagram: images only in the track, then ONE full-width CTA bar, the
 *     heart/comment/share + bookmark row, and a username + headline caption.
 *
 * `surface` picks which. Cards arrive with each asset resolved to
 * { url, mime_type }.
 */
export default function CarouselAdPreview({
  brand = {},
  primaryText = "",
  destinationUrl = null,  // the ad's landing url — the link row's ONLY source
  cta = "LEARN_MORE",
  cards = [],
  width = 320,
  surface = "facebook",
  loading = false,        // card asset ids known, urls still resolving
}) {
  const usable = (cards || []).filter((c) => hasPreviewableMedia(c.asset));
  const isIG = surface === "instagram";

  const shell = "bg-card border border-slate/15 rounded-xl shadow-sm overflow-hidden text-ink";

  if (usable.length === 0) {
    return (
      <div className={shell} style={{ width }}>
        <Header brand={brand} isIG={isIG} />
        {loading ? (
          <MediaSkeleton aspectRatio="1/1" />
        ) : (
          <PreviewEmptyState aspectRatio="1/1" hint="Add card images to preview the carousel" />
        )}
      </div>
    );
  }

  return isIG ? (
    <InstagramCarousel shell={shell} width={width} brand={brand} primaryText={primaryText} cta={cta} cards={usable} />
  ) : (
    <FacebookCarousel
      shell={shell} width={width} brand={brand} primaryText={primaryText}
      destinationUrl={destinationUrl} cta={cta} cards={usable}
    />
  );
}

// ── Facebook feed ─────────────────────────────────────────────────────────

function FacebookCarousel({ shell, width, brand, primaryText, destinationUrl, cta, cards }) {
  const { text: truncatedPrimary } = truncateForDisplay("primary_text", primaryText || "");
  const domain = displayDomain(destinationUrl);
  return (
    <div className={shell} style={{ width }}>
      <Header brand={brand} isIG={false} />
      {primaryText && <p className="text-[11px] px-2.5 pb-1.5 leading-snug break-words">{truncatedPrimary}</p>}
      <CarouselTrack trackClassName="flex gap-2 overflow-x-auto px-2.5 pb-2 snap-x snap-mandatory" showArrows={cards.length > 1}>
        {cards.map((card, i) => {
          const { text: headlineText } = truncateForDisplay("headline", card.headline || "");
          // 78% leaves the next card peeking (the swipe cue Meta shows) while
          // keeping the image itself big enough to read. Matches how much of the
          // feed width a real Facebook carousel card takes.
          return (
            <div key={i} className="shrink-0 w-[78%] snap-start rounded-md overflow-hidden border border-slate/15 bg-card">
              <div className="bg-slate/10 aspect-square">
                <PreviewMedia asset={card.asset} className="w-full h-full object-cover" />
              </div>
              {(card.headline || cta) && (
                <div className="flex items-center gap-2 px-2 py-1.5 bg-slate/5 border-t border-slate/10">
                  <div className="flex-1 min-w-0">
                    {card.headline ? (
                      <p className="text-[10px] font-semibold leading-tight break-words">{headlineText}</p>
                    ) : domain ? (
                      // The ad's destination, not the brand's domain and not a
                      // placeholder. See displayDomain.js.
                      <p className="text-[9px] text-slate leading-tight truncate">{domain}</p>
                    ) : (
                      <p className="text-[9px] text-apricot-deep leading-tight truncate">Add a destination</p>
                    )}
                  </div>
                  {cta && (
                    <button type="button" className="bg-slate/15 text-ink text-[9px] font-semibold px-2 py-1 rounded-md whitespace-nowrap shrink-0">
                      {ctaLabel(cta)}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </CarouselTrack>
      <ReactionsRow variant="facebook" />
    </div>
  );
}

// ── Instagram feed ────────────────────────────────────────────────────────

function InstagramCarousel({ shell, width, brand, primaryText, cta, cards }) {
  const { text: truncatedPrimary } = truncateForDisplay("primary_text", primaryText || "");
  const firstHeadline = truncateForDisplay("headline", cards[0]?.headline || "").text;
  const username = (brand?.name || "Your Brand").toString().toLowerCase().replace(/\s+/g, "");
  return (
    <div className={shell} style={{ width }}>
      <Header brand={brand} isIG />
      {/* Images only in the track; dots show the multi-card affordance. */}
      <CarouselTrack trackClassName="flex gap-1 overflow-x-auto snap-x snap-mandatory" showArrows={cards.length > 1}>
        {cards.map((card, i) => (
          <div key={i} className="shrink-0 w-full snap-start bg-slate/10 aspect-square">
            <PreviewMedia asset={card.asset} className="w-full h-full object-cover" />
          </div>
        ))}
      </CarouselTrack>
      {cards.length > 1 && (
        <div className="flex items-center justify-center gap-1 py-1.5">
          {cards.map((_, i) => (
            <span key={i} className={`w-1 h-1 rounded-full ${i === 0 ? "bg-plum" : "bg-slate/30"}`} />
          ))}
        </div>
      )}
      {/* One full-width CTA bar (IG shows a single CTA, not per-card). */}
      {cta && (
        <div className="flex items-center justify-between px-2.5 py-1.5 border-t border-slate/10 text-[11px] font-semibold">
          <span>{ctaLabel(cta)}</span>
          <span className="text-slate">›</span>
        </div>
      )}
      <ReactionsRow variant="instagram" />
      {/* Caption: bold username + first card's headline, then the primary text. */}
      <div className="px-2.5 pb-2 text-[11px] leading-snug">
        {firstHeadline && (
          <span className="font-semibold mr-1">{username}</span>
        )}
        {firstHeadline && <span className="font-semibold">{firstHeadline}</span>}
        {primaryText && (
          <p className="text-ink/85 break-words mt-0.5">
            {truncatedPrimary}
            <span className="text-slate"> more</span>
          </p>
        )}
      </div>
    </div>
  );
}

// ── Shared chrome ─────────────────────────────────────────────────────────

/**
 * Scrollable card track with left/right nav arrows overlaid on the media — the
 * swipe affordance Meta shows on a real carousel. Clicking an arrow scrolls the
 * container by ~85% of its width so the next/previous card snaps into view;
 * native scroll/drag still works too. Arrows are hidden for a single card.
 */
function CarouselTrack({ children, trackClassName, showArrows = true }) {
  const ref = useRef(null);
  const nudge = (dir) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };
  return (
    <div className="relative">
      <div ref={ref} className={trackClassName}>
        {children}
      </div>
      {showArrows && (
        <>
          <ArrowButton dir="left" onClick={() => nudge(-1)} />
          <ArrowButton dir="right" onClick={() => nudge(1)} />
        </>
      )}
    </div>
  );
}

// bg-card / text-ink are theme tokens, so the arrow stays legible both ways: a
// dark glyph on white in light mode, a light glyph on the raised surface in dark.
function ArrowButton({ dir, onClick }) {
  const isLeft = dir === "left";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isLeft ? "Previous card" : "Next card"}
      className={`absolute top-1/2 -translate-y-1/2 ${isLeft ? "left-2" : "right-2"} z-10 w-6 h-6 rounded-full bg-card/90 backdrop-blur-sm shadow-sm border border-slate/25 flex items-center justify-center text-ink/80 hover:bg-card hover:text-ink transition-colors`}
    >
      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {isLeft ? <path d="M15 18l-6-6 6-6" /> : <path d="M9 18l6-6-6-6" />}
      </svg>
    </button>
  );
}

/**
 * ⚠️ THE NAME IS GIVEN, NOT DERIVED. This used to build an Instagram handle by
 * lowercasing the Page name and deleting its spaces, so a Page called "Blot AI"
 * rendered as "blotai" while the real account is "blot.dev" — a username that
 * does not exist, shown to the owner as though it were theirs. The caller
 * resolves the right identity per surface (advertiserFor) and hands it over.
 */
function Header({ brand, isIG }) {
  const name = brand?.name || "Your Brand";
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1.5">
      <div className="w-6 h-6 rounded-full bg-plum/15 flex items-center justify-center text-plum text-[9px] font-medium shrink-0">
        {brand?.avatar_url ? (
          <img src={brand.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover" />
        ) : (
          (name || "B").slice(0, 1).toUpperCase()
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-semibold leading-tight truncate">{name}</p>
        <p className="text-[9px] text-slate leading-tight">{isIG ? "Ad" : "Sponsored"}</p>
      </div>
      <button type="button" className="text-slate p-0.5 -mr-0.5" aria-label="More options">
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
        </svg>
      </button>
    </div>
  );
}

function ReactionsRow({ variant }) {
  // Instagram puts a bookmark on the right; Facebook shows the share on the right.
  return (
    <div className="flex items-center gap-3 px-2.5 py-1.5 text-slate">
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 1 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/></svg>
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>
      {variant === "instagram" && (
        <svg className="w-4 h-4 ml-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
      )}
    </div>
  );
}
