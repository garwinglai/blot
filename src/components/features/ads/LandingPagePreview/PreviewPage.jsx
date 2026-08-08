"use client";

import { useRef } from "react";

/**
 * The page itself: equal-height slices of one full-page screenshot, stacked back into a
 * continuous page, with every finding marked on the section it belongs to.
 *
 * Sections come from the analysis, but the page is scraped LIVE — so a page the owner has edited
 * since can come back with a different number of sections. When a finding points past what we
 * got, we say the page changed rather than confidently ringing the wrong part.
 */
export default function PreviewPage({ sections = [], findings = [], truncated = false }) {
  const firstMarkRef = useRef(null);

  const placed = findings.filter((f) => Number.isFinite(f.section) && f.section >= 1 && f.section <= sections.length);
  const stale = findings.some((f) => Number.isFinite(f.section) && f.section > sections.length);
  // Findings that apply to the whole page (or whose section we lost) are listed above it rather
  // than pinned to an arbitrary slice.
  const unplaced = findings.filter((f) => !placed.includes(f));
  const firstMarked = placed.length ? Math.min(...placed.map((f) => f.section)) : null;

  // Scroll once the marked section has actually laid out. On image load rather than on mount:
  // before the JPEG decodes the stack has no height and scrolling does nothing.
  const revealFirstMark = () => firstMarkRef.current?.scrollIntoView({ block: "center" });

  return (
    <div>
      {stale && (
        <p className="mb-3 rounded-lg border border-slate/12 bg-slate/[0.03] px-3 py-2 text-[12px] text-ink/70">
          This page looks different from when Blot read it, so not every spot could be marked. Some of it may already be fixed.
        </p>
      )}

      {unplaced.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {unplaced.map((f, i) => (
            <li key={i} className="text-[12px] leading-snug text-ink/70">{f.label}</li>
          ))}
        </ul>
      )}

      <div className="overflow-hidden rounded-lg border border-slate/12">
        {sections.map((src, i) => {
          const here = placed.filter((f) => f.section === i + 1);
          const isFirstMark = firstMarked === i + 1;
          return (
            <div key={i} ref={isFirstMark ? firstMarkRef : null} className="relative">
              {here.length > 0 && (
                <>
                  {/* Above the image but must not eat scroll or clicks on it. */}
                  <div className="pointer-events-none absolute inset-0 z-10 ring-2 ring-inset ring-plum" />
                  <div className="absolute left-2 top-2 z-10 max-w-[85%] space-y-1">
                    {here.map((f, k) => (
                      <span key={k} className="block rounded bg-plum px-1.5 py-0.5 text-[11px] font-medium leading-snug text-paper">
                        {f.label}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`Your page, part ${i + 1} of ${sections.length}`}
                className="block w-full"
                onLoad={isFirstMark ? revealFirstMark : undefined}
              />
            </div>
          );
        })}
      </div>

      {truncated && (
        <p className="mt-2 text-[12px] text-ink/55">
          This is the top of your page. It carries on past what Blot captured.
        </p>
      )}
    </div>
  );
}
