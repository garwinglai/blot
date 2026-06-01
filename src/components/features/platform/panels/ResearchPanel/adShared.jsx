"use client";

import { useState } from "react";

const PAGE_PICTURE_VERSION = "v25.0";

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
