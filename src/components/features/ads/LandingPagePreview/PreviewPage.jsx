"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import RecommendationList from "./RecommendationList";
import ViewportTabs from "./ViewportTabs";

// A phone page rendered at the full width of a wide column stops looking like a phone and takes
// four screens of scrolling to skim. Capping it at roughly a handset keeps the whole thing legible
// and lets the owner see far more of their page at once, which is the point of looking at it here.
const MOBILE_MAX_WIDTH = 300;

/**
 * The page on the left, what to change on the right.
 *
 * The page is ONE continuous image the owner scrolls, the same way they'd scroll their own site,
 * and it can be shown as either device. Blot reads both because they fail differently: a page can
 * be clean on a phone and have a stranded buy button on a desktop.
 *
 * The link between the columns is the scroll: a recommendation knows its device and which screen of
 * it, so clicking one switches to that device and moves the page to the spot. Section granularity
 * is on purpose — vision models are unreliable at pixel coordinates and reliable at "which screen".
 */
export default function PreviewPage({ views, findings = [] }) {
  const scrollRef = useRef(null);
  const imgRef = useRef(null);
  const available = Object.keys(views);
  const [viewport, setViewport] = useState(available.includes("mobile") ? "mobile" : available[0]);
  const [active, setActive] = useState(null);

  const view = views[viewport];
  const isMobile = viewport === "mobile";

  // Only the recommendations for the device on screen can be pointed at. The rest stay visible on
  // their own tab, with the count on the tab saying they're there.
  const shown = findings.filter((f) => (f.viewport || "mobile") === viewport);
  const counts = available.reduce(
    (acc, k) => ({ ...acc, [k]: findings.filter((f) => (f.viewport || "mobile") === k).length }),
    {},
  );

  // The image renders at the column's width, not the capture's, so every offset computed from the
  // capture has to be scaled by however much it shrank to fit.
  const scale = useCallback(
    () => (imgRef.current?.clientWidth || view.width) / view.width,
    [view.width],
  );
  const sectionTop = useCallback((section) => (section - 1) * view.sectionHeight * scale(), [view.sectionHeight, scale]);

  const scrollTo = useCallback((section) => {
    if (section == null || !scrollRef.current) return;
    // A little above the section, so it doesn't sit flush against the top edge.
    scrollRef.current.scrollTo({ top: Math.max(0, sectionTop(section) - 12), behavior: "smooth" });
  }, [sectionTop]);

  const select = (i) => {
    setActive(i);
    scrollTo(shown[i]?.section);
  };

  // Switching device resets the selection: index 2 on the phone is a different recommendation
  // from index 2 on the desktop, and carrying it over would band an unrelated part of the page.
  useEffect(() => {
    setActive(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [viewport]);

  const activeSection = active != null ? shown[active]?.section : null;
  // A page the owner has edited since can be shorter than it was when Blot read it.
  const stale = shown.some((f) => f.section != null && sectionTop(f.section) > view.height * scale());

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 md:flex-row md:gap-4">
      {/* The page. Scrolls on its own so the recommendations stay put beside it. */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate/12 bg-white md:basis-0">
        <div className={`relative mx-auto ${isMobile ? "border-x border-slate/10" : ""}`} style={isMobile ? { maxWidth: MOBILE_MAX_WIDTH } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={view.src}
            alt={`Your landing page on ${isMobile ? "a phone" : "a desktop"}`}
            className="block w-full"
            onLoad={() => scrollTo(activeSection)}
          />
          {activeSection != null && (
            <div
              className="pointer-events-none absolute inset-x-0 border-y-2 border-plum bg-plum/10"
              style={{ top: sectionTop(activeSection), height: view.sectionHeight * scale() }}
            />
          )}
        </div>
        {view.truncated && (
          <p className="px-3 py-2 text-center text-[11px] text-ink/45">
            This is the top of your page. It carries on past what Blot captured.
          </p>
        )}
      </div>

      {/* What to change. Narrower, and scrolls independently of the page. */}
      <div className="flex min-h-0 shrink-0 flex-col md:w-[280px] lg:w-[320px]">
        <div className="mb-2 shrink-0">
          <ViewportTabs available={available} value={viewport} onChange={setViewport} counts={counts} />
        </div>
        <p className="mb-2 shrink-0 text-[11px] font-medium uppercase tracking-wide text-ink/40">
          {shown.length
            ? `${shown.length} recommendation${shown.length === 1 ? "" : "s"} on ${isMobile ? "mobile" : "desktop"}`
            : "Blot's read"}
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {stale && (
            <p className="mb-2 rounded-lg border border-slate/12 bg-slate/[0.03] px-2.5 py-2 text-[11px] leading-snug text-ink/60">
              Your page looks different from when Blot read it, so a spot or two may not line up. Some of it may already be fixed.
            </p>
          )}
          <RecommendationList items={shown} activeIndex={active} onSelect={select} viewport={viewport} />
        </div>
      </div>
    </div>
  );
}
