"use client";

import { useEffect, useRef, useState } from "react";
import { runningDays } from "@/lib/ads/research/groupByAdvertiser";
import { cardImageUrl, useMediaSrc } from "@/components/features/platform/panels/ResearchPanel/media";

/**
 * One competitor ad, drawn the way the Ad Library draws it.
 *
 * The shape copies Meta's on purpose: header, copy, creative, then a footer with
 * the destination and the button. Owners who run ads already read this layout,
 * and can check any card against the real thing.
 *
 * ⚠️ Videos play only while on screen. Many fbcdn mp4s autoplaying at once cost
 * tens of megabytes and stutter the scroll, so an IntersectionObserver plays each
 * as it enters and pauses it as it leaves.
 *
 * ⚠️ muted and playsInline are required. Browsers block autoplay with sound, and
 * iOS Safari takes an unmuted video fullscreen, so without both it will not play
 * on a phone.
 */
export default function CompetitorAdTile({ ad }) {
  const { src, onError, failed } = useMediaSrc(cardImageUrl(ad));
  const videoRef = useRef(null);
  const [videoBroken, setVideoBroken] = useState(false);
  const video = !videoBroken ? ad.creative_video_url : null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    // ⚠️ play() can reject for reasons we cannot detect ahead of time (data saver,
    // OS-level reduced motion, a backgrounded tab), so the rejection is caught.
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
   * ⚠️ Trimmed before the truthiness check. Meta returns a whitespace-only body on
   * some ads, and " " is truthy. When the body is blank the headline moves up
   * rather than leaving an empty paragraph.
   */
  const rawBody = (ad.ad_creative_bodies?.[0] || "").trim();
  const headline = (ad.ad_creative_link_titles?.[0] || "").trim();

  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-silver/30 bg-raised">
      <header className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-2">
        <span className="truncate text-[12.5px] font-semibold text-ink">{ad.page_name}</span>
        {/* Run time is the only performance signal here, since Meta publishes no
            spend, impressions or click-through. The dot is green because
            still-running is the good state. */}
        {days != null && (
          <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-slate">
            <span className="h-1.5 w-1.5 rounded-full bg-sage" aria-hidden="true" />
            {formatRun(days)}
          </span>
        )}
      </header>

      {/* Meta clamps the body to a few lines with a "See more". Three lines is
          the same idea without a control that would do nothing here.

          ⚠️ The gap below is a margin, not padding. A clamp is `overflow: hidden`,
          which clips at the padding box, so bottom padding would show a sliver
          of the fourth line under the ellipsis. */}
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
            {/* The host is the label, the link is the page this ad sells on. Runs
                without link_url keep the host as plain text rather than a dead link.

                rel matters: this is a competitor's url opened from the owner's
                account. noreferrer keeps our panel out of their analytics, and
                nofollow keeps us from endorsing it. */}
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
 * Rounded down to the unit the data supports. Past a year, "over a year" avoids
 * false precision on a number Meta only reports as a start date.
 */
function formatRun(days) {
  if (days < 45) return `${days}d running`;
  if (days < 365) return `${Math.floor(days / 30)}mo running`;
  return "over a year";
}
