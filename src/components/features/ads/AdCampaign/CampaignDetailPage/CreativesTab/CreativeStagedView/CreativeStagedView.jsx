"use client";

import { useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import CreativeNavList from "./CreativeNavList";
import CreativePreviewArea from "./CreativePreviewArea";

/**
 * Staged editor view: left nav (angles → ads) | right preview + editable fields.
 *
 * Renders when cohort_drafts has rows. The active ad lives in the URL
 * (`?ad=N`) so refresh, share-link, and chat all stay in sync. Chat reads
 * the same query param via pageContext.active_ad_index so Blot's advice
 * scopes to whatever the user has selected.
 *
 * No internal selection state — URL is the single source of truth.
 */
export default function CreativeStagedView({ draft, brand, products, planId }) {
  const creatives = draft?.creatives || [];
  const searchParams = useSearchParams();

  const urlIdx = parseAdParam(searchParams?.get("ad"));
  const focusedAdIndex = creatives.some((c) => c.ad_index === urlIdx)
    ? urlIdx
    : (creatives[0]?.ad_index ?? 0);

  // Snap URL down if the focused ad disappears (e.g. user said "remove ad 3").
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (creatives.length === 0) return;
    if (!creatives.some((c) => c.ad_index === urlIdx)) {
      const nextIdx = creatives[0]?.ad_index ?? 0;
      writeAdParam(nextIdx);
    }
  }, [creatives, urlIdx]);

  const onFocus = useCallback((idx) => writeAdParam(idx), []);

  const focused = creatives.find((c) => c.ad_index === focusedAdIndex) || creatives[0] || null;

  return (
    <div className="h-full flex overflow-hidden">
      <div className="shrink-0 w-[200px] border-r border-slate/10 bg-paper/40">
        <CreativeNavList
          creatives={creatives}
          focusedAdIndex={focused?.ad_index}
          onFocus={onFocus}
        />
      </div>
      <div className="flex-1 min-w-0">
        <CreativePreviewArea
          creative={focused}
          brand={brand}
          products={products}
          planId={planId}
        />
      </div>
    </div>
  );
}

function parseAdParam(raw) {
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function writeAdParam(idx) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (idx == null) url.searchParams.delete("ad");
  else url.searchParams.set("ad", String(idx));
  window.history.replaceState(null, "", url.toString());
}
