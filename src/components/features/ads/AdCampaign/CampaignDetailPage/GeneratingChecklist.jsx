"use client";

import { CheckIcon } from "@heroicons/react/16/solid";

/**
 * The ads being built, one row each, ticked off as each lands (owner call 2026-09-29).
 *
 * Done is read from each ad's own content (generatingAdIndexes), never from the count: the
 * build makes several at once and they land in any order. A finished row opens its ad, which
 * the owner can look at while the rest build. A row still building opens nothing yet.
 */
export default function GeneratingChecklist({ ads = [], onGoToAd = null }) {
  if (!ads.length) return null;
  return (
    <ul className="max-h-[9.5rem] overflow-y-auto overscroll-contain px-1 pb-1 [scrollbar-width:thin]" aria-label="Ads being built">
      {ads.map((ad) => {
        const open = ad.done && onGoToAd ? () => onGoToAd(ad.adIndex) : null;
        const Row = open ? "button" : "div";
        return (
          <li key={ad.adIndex}>
            <Row
              {...(open ? { type: "button", onClick: open, title: `Open ${ad.name}` } : {})}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left ${open ? "hover:bg-ink/[0.04] transition-colors" : ""}`}
            >
              <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center" aria-hidden="true">
                {ad.done ? (
                  <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-plum">
                    <CheckIcon className="h-2.5 w-2.5 text-on-plum" />
                  </span>
                ) : (
                  <span className="h-3 w-3 rounded-full border-2 border-plum/25 border-t-plum animate-spin motion-reduce:animate-none" />
                )}
              </span>
              <span className={`min-w-0 flex-1 truncate text-[12px] ${ad.done ? "text-ink" : "text-slate"}`}>{ad.name}</span>
              <span className="sr-only">{ad.done ? "done" : "still building"}</span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}
