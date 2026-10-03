"use client";

import { useMemo } from "react";
import { ChevronRightIcon } from "@heroicons/react/16/solid";
import { useAssets } from "@/hooks/brand";
import GeneratingAdThumb from "./GeneratingAdThumb";

/**
 * The ads being built, one row each, ticked off as each lands (owner call 2026-09-29).
 *
 * Done is read from each ad's own content (generatingAdIndexes), never from the count: the
 * build makes several at once and they land in any order. A finished row shows its picture
 * and opens its ad, which the owner can look at while the rest build. A row still building
 * opens nothing yet.
 */
export default function GeneratingChecklist({ ads = [], onGoToAd = null }) {
  const { rawAssets } = useAssets();
  // Pictures only: a video's row keeps the tile, since an <img> can't draw one.
  const urlById = useMemo(() => new Map((rawAssets || [])
    .filter((a) => a?.url && !(a.mime_type || "").startsWith("video/"))
    .map((a) => [a.id, a.url])), [rawAssets]);
  if (!ads.length) return null;

  return (
    <ul className="flex flex-col gap-0.5 px-2 pb-2" aria-label="Ads being built">
      {ads.map((ad) => {
        const open = ad.done && onGoToAd ? () => onGoToAd(ad.adIndex) : null;
        const Row = open ? "button" : "div";
        return (
          <li key={ad.adIndex}>
            <Row
              {...(open ? { type: "button", onClick: open, title: `Open ${ad.name}` } : {})}
              className={`group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${open ? "hover:bg-ink/[0.04] transition-colors" : ""}`}
            >
              <GeneratingAdThumb done={ad.done} url={ad.assetId ? urlById.get(ad.assetId) || null : null} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[12px] leading-snug ${ad.done ? "text-ink" : "text-slate"}`}>{ad.name}</span>
                <span aria-hidden="true" className={`block text-[11px] leading-snug ${ad.done ? "text-plum" : "text-slate/70"}`}>
                  {ad.done ? "Ready to look at" : "Making it…"}
                </span>
              </span>
              <span className="sr-only">{ad.done ? "done" : "still building"}</span>
              {open && (
                <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-slate/50 transition-colors group-hover:text-ink" aria-hidden="true" />
              )}
            </Row>
          </li>
        );
      })}
    </ul>
  );
}
