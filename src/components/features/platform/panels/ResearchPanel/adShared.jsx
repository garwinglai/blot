"use client";

import { useState } from "react";
import Tooltip from "@/components/ui/Tooltip";
import PlatformIcon from "./PlatformIcon";

const PAGE_PICTURE_VERSION = "v25.0";

// Where a platform glyph should link the user — the advertiser's page on that
// platform. Facebook always resolves via the numeric page id (works for older
// saved ads too); Instagram needs the handle captured at normalize time, so its
// link is only present when the ad actually ran on Instagram.
function platformHref(ad, platform) {
  const p = platform?.toUpperCase();
  if (p === "FACEBOOK") {
    return ad.page_url || (ad.page_id ? `https://www.facebook.com/${ad.page_id}` : null);
  }
  if (p === "INSTAGRAM") return ad.instagram_url || null;
  return null;
}

// Footer platform glyphs that deep-link to the advertiser's Facebook / Instagram
// page. Falls back to a plain (non-clickable) glyph when we have no link for that
// platform. stopPropagation keeps a click from also opening the card's modal.
export function PlatformLinks({ ad, platforms, limit, className = "gap-1.5" }) {
  const list = limit ? platforms.slice(0, limit) : platforms;
  return (
    <div className={`flex items-center ${className}`}>
      {list.map((p) => {
        const href = platformHref(ad, p);
        if (!href) {
          // No deep-link for this platform — say so on hover instead of leaving
          // a dead-looking glyph.
          const key = p?.toUpperCase();
          const tip =
            key === "INSTAGRAM"
              ? "Instagram handle not found."
              : key === "FACEBOOK"
                ? "Facebook handle not found."
                : null;
          return (
            <Tooltip key={p} label={tip} className="cursor-default text-slate/65">
              <PlatformIcon platform={p} />
            </Tooltip>
          );
        }
        const label = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
        return (
          <a
            key={p}
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="hover:text-ink transition-colors"
            aria-label={`Open ${label} page`}
          >
            <PlatformIcon platform={p} />
          </a>
        );
      })}
    </div>
  );
}

// Longevity is the strongest public signal of what's working (Meta hides
// spend/CTR), so we surface "how long it has run" prominently.
export function formatRunningSince(startTime) {
  if (!startTime) return null;
  const start = new Date(startTime);
  const days = Math.floor((Date.now() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (days < 1) return "Running today";
  if (days < 30) return `Running ${days}d`;
  if (days < 365) return `Running ${Math.floor(days / 30)}mo`;
  return `Running ${(days / 365).toFixed(1)}y`;
}

// Fallback when an ad has no creative URL (or it 404s — fbcdn links expire):
// the page's profile photo via the Graph picture endpoint (no auth needed).
export function BrandLogo({ pageId, pageName }) {
  const [errored, setErrored] = useState(false);
  const initials = (pageName || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  if (!pageId || errored) {
    return (
      <div className="aspect-square w-full flex items-center justify-center bg-slate/8 text-slate/65 text-2xl font-semibold">
        {initials}
      </div>
    );
  }

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={`https://graph.facebook.com/${PAGE_PICTURE_VERSION}/${pageId}/picture?type=large`}
      alt={`${pageName || "Brand"} logo`}
      loading="lazy"
      onError={() => setErrored(true)}
      className="aspect-square w-full object-cover bg-slate/8"
    />
  );
}

// A live dot separates ads running now from ones the advertiser has retired.
export function StatusLine({ ad }) {
  const running = formatRunningSince(ad.ad_delivery_start_time);
  if (ad.is_active === false) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-slate/65">
        <span className="w-1.5 h-1.5 rounded-full bg-slate/40 shrink-0" />
        Ended
      </p>
    );
  }
  if (!running) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-slate/65">
      {ad.is_active === true && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
      {running}
    </p>
  );
}
