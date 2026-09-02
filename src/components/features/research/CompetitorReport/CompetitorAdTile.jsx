"use client";

import { useEffect, useRef, useState } from "react";
import { runningDays } from "@/lib/ads/research/groupByAdvertiser";
import { cardImageUrl, useMediaSrc } from "@/components/features/platform/panels/ResearchPanel/media";

/**
 * One competitor ad, drawn the way the Ad Library draws it.
 *
 * ⚠️ THE SHAPE IS COPIED FROM META ON PURPOSE. Header, then the copy, then the
 * creative, then a footer with the destination and the button. An owner-operator
 * who already runs ads has scrolled the Ad Library; matching its layout means
 * they read these without being taught a new card, and they can check any of
 * them against the real thing. A square thumbnail grid was faster to build and
 * threw away the copy, which is half of what makes an ad worth studying.
 *
 * ⚠️ VIDEOS PLAY ONLY WHILE THEY ARE ON SCREEN, WHICH IS HOW THEY CAN ALL PLAY.
 * Fifteen fbcdn mp4s autoplaying at once is tens of megabytes and a stuttering
 * scroll on the device most of these visitors are using. An IntersectionObserver
 * starts each as it enters and pauses it as it leaves, so every visible card is
 * moving at a fraction of the bandwidth. Off screen it holds the poster frame,
 * which is what a paused video shows anyway.
 *
 * ⚠️ MUTED AND playsInline ARE NOT STYLE CHOICES. Every browser blocks autoplay
 * with sound, and iOS Safari takes an unmuted video fullscreen. Without both,
 * this silently does not play on a phone.
 */
export default function CompetitorAdTile({ ad }) {
  const { src, onError, failed } = useMediaSrc(cardImageUrl(ad));
  const videoRef = useRef(null);
  const [videoBroken, setVideoBroken] = useState(false);
  const video = !videoBroken ? ad.creative_video_url : null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    // ⚠️ play() REJECTS, and an unhandled rejection here is a console error on
    // every card. Browsers refuse autoplay for reasons we cannot detect ahead of
    // time (data saver, reduced motion at the OS level, a backgrounded tab).
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [video]);

  const days = runningDays(ad);
  /**
   * ⚠️ TRIMMED BEFORE THE TRUTHINESS CHECK. Meta returns a whitespace-only body
   * on some ads, and " " is truthy — so `bodies[0] || ""` kept it and the card
   * rendered an empty paragraph where the copy should be. Seen live on two
   * different advertisers. When the body is blank the headline moves up rather
   * than leaving a hole.
   */
  const rawBody = (ad.ad_creative_bodies?.[0] || "").trim();
  const headline = (ad.ad_creative_link_titles?.[0] || "").trim();

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-silver/30 bg-raised">
      <header className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2">
        <span className="truncate text-[12.5px] font-semibold text-ink">{ad.page_name}</span>
        {/* ⚠️ RUN TIME IS THE ONLY PERFORMANCE SIGNAL THAT EXISTS HERE. Meta
            publishes no spend, no impressions and no click-through, so how long
            an ad has survived is the entire basis for calling anything a winner.
            The dot is green because still-running is the good state. */}
        {days != null && (
          <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-slate">
            <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
            {formatRun(days)}
          </span>
        )}
      </header>

      {/* Meta clamps the body to a few lines with a "See more". Three lines is
          the same idea without a control that would do nothing here.

          ⚠️ THE GAP BELOW IS A MARGIN, NOT PADDING, AND THE CLAMP IS WHY. A clamp
          is `overflow: hidden`, which clips at the PADDING box — so with `pb-2`
          the fourth line rendered into that 8px strip and a sliver of it showed
          under the ellipsis. Measured: a 59px content box (exactly three lines)
          inside a 67px padding box, with line four visible in the difference.
          Margin sits outside the clip, so there is nothing for text to bleed
          into. */}
      {(rawBody || headline) && (
        <p className="line-clamp-3 px-3 mb-2 text-[12px] leading-relaxed text-slate">
          {rawBody || headline}
        </p>
      )}

      <div className="relative aspect-[4/5] w-full bg-coal/40">
        {video ? (
          <video
            ref={videoRef}
            src={video}
            poster={!failed ? src : undefined}
            muted
            loop
            playsInline
            preload="none"
            onError={() => setVideoBroken(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : src && !failed ? (
          <img
            src={src}
            alt={`${ad.page_name || "Competitor"} ad`}
            loading="lazy"
            decoding="async"
            onError={onError}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          // fbcdn urls are signed and expire, so some creative will 404. The
          // copy and the run time are what the finding rests on either way.
          <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] leading-snug text-slate">
            Creative no longer available
          </div>
        )}
      </div>

      {/* Meta's own footer: the destination in small caps, the headline, the
          button. It is where a reader looks to see what the ad is actually
          selling and what it asks them to do. */}
      {(ad.link_domain || headline || ad.cta_text) && (
        <footer className="flex items-center justify-between gap-2 border-t border-silver/20 px-3 py-2">
          <span className="min-w-0">
            {/* ⚠️ THE HOST IS THE LABEL, THE LINK IS THE PAGE. Meta shows the bare
                domain and so do we, but "see the landing page" means the page
                this ad sells on, not the brand's homepage. Older stored runs
                have no link_url, so the host stays plain text rather than
                becoming a dead link.

                rel is not decoration here: this is a competitor's url opened
                from inside the owner's account. noreferrer keeps our panel out
                of their analytics, and nofollow keeps us from endorsing it. */}
            {ad.link_domain && (ad.link_url ? (
              <a
                href={ad.link_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={(e) => e.stopPropagation()}
                className="block truncate text-[10px] uppercase tracking-wide text-slate underline decoration-slate/30 underline-offset-2 transition-colors hover:text-ink"
                title={`Open ${ad.link_domain.toLowerCase()} in a new tab`}
              >
                {ad.link_domain}
              </a>
            ) : (
              <span className="block truncate text-[10px] uppercase tracking-wide text-slate">
                {ad.link_domain}
              </span>
            ))}
            {headline && (
              <span className="block truncate text-[12px] font-medium text-ink">{headline}</span>
            )}
          </span>
          {ad.cta_text && (
            <span className="shrink-0 rounded bg-silver/20 px-2 py-1 text-[11px] font-medium text-ink">
              {ad.cta_text}
            </span>
          )}
        </footer>
      )}
    </article>
  );
}

/**
 * ⚠️ ROUNDED DOWN TO THE UNIT THAT IS TRUE. "14 months" from a start date we
 * trust to the day is false precision on a number Meta itself only reports as a
 * start; "over a year" is the claim the data actually supports.
 */
function formatRun(days) {
  if (days < 45) return `${days}d running`;
  if (days < 365) return `${Math.floor(days / 30)}mo running`;
  return "over a year";
}
