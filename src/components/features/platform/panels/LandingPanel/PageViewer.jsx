"use client";

import { useEffect, useRef, useState } from "react";
import usePageImage from "@/hooks/landingPage/usePageImage";

/**
 * The whole page, as the owner would scroll it, with the place a finding is about banded.
 *
 * ⚠️ IT USED TO BE A COLUMN AND IT IS NOW A DRAWER — see PageDrawer. Pinned beside the findings it
 * spent a third of the panel showing mostly parts of the page nothing was about. What it is
 * genuinely good at is the findings a crop CANNOT show: flow across screens, a thing repeated four
 * times, how far down the page the offer finally appears. That is worth opening for, not worth
 * having open.
 *
 * ⚠️ THE SCROLL MATH DEPENDS ON THE RENDER WIDTH MATCHING THE TILER'S. A finding's `section` was
 * produced by slicing the page into one-screen tiles at VIEWPORTS[viewport].width; the API renders
 * this image at the same width and hands back `sectionHeight` in those pixels. So section N begins
 * at (N-1) * sectionHeight, scaled by however wide we are actually drawing it. That scaling is also
 * what lets a 1024px desktop render sit in the same drawer as a 640px phone one with no new maths.
 */
export default function PageViewer({ auditId, viewport = "mobile", activeSection = 0 }) {
  const { image, state } = usePageImage(
    auditId ? `/api/landing-page/audits/${auditId}/page?viewport=${viewport}` : null,
    { headers: ["X-Page-Width", "X-Page-Section-Height", "X-Page-Truncated"] },
  );

  // How wide we are ACTUALLY drawing the image. Read from the DOM rather than assumed, because the
  // panel is resizable — and held in state, not a ref, because the band's position is rendered
  // output: a ref would leave it drawn at the wrong offset until something else re-rendered.
  const [renderedWidth, setRenderedWidth] = useState(0);
  const scrollRef = useRef(null);
  const imgRef = useRef(null);

  const width = Number(image?.["X-Page-Width"]) || 640;
  const sectionHeight = Number(image?.["X-Page-Section-Height"]) || 1344;
  const truncated = image?.["X-Page-Truncated"] === "1";

  // Track the drawn width so the band stays aligned when the panel is resized.
  useEffect(() => {
    const el = imgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(([entry]) => setRenderedWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [state]);

  // Scroll the banded section into view when a finding is selected, or when the device is switched
  // while one is — the same place on the other render is the point of switching.
  useEffect(() => {
    if (!image || !activeSection || !scrollRef.current || !renderedWidth) return;
    scrollRef.current.scrollTo({
      top: (activeSection - 1) * sectionHeight * (renderedWidth / width),
      behavior: "smooth",
    });
  }, [activeSection, image, renderedWidth, sectionHeight, width]);

  if (state === "loading") {
    return <div className="h-full rounded-lg bg-slate/5 animate-pulse" aria-hidden="true" />;
  }
  // Nothing to show, and nothing worth saying: the report stands on its own without the picture.
  if (state !== "ready" || !image) return null;

  const scale = renderedWidth ? renderedWidth / width : 0;

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto rounded-lg bg-paper/40">
      {/**
       * ⚠️ THE PHONE RENDER IS HELD NARROWER THAN THE DESKTOP ONE, AND BOTH SCALE WITH THE PANEL.
       * Stretching a 640px phone capture across a full-width drawer blows it up to nearly double
       * size — text the size of a headline, a hero the height of the screen, a page that reads as
       * nothing like what a visitor sees. But a FIXED 400px cap does not scale: drag the panel wider
       * and the desktop render grew while the phone sat there, so the two stopped being comparable
       * at exactly the moment there was room to compare them.
       *
       * A percentage keeps the proportion at every panel width. Clamped at both ends so a narrow
       * panel does not shrink it to a thumbnail and a very wide one does not undo the point.
       *
       * ⚠️ THE BAND LIVES IN HERE, NOT IN THE SCROLLER. Positioned against the scroll container it
       * spanned the full drawer while the image sat centred inside it, so the highlight ran off both
       * sides of the thing it was highlighting.
       */}
      <div
        className="relative mx-auto w-full"
        style={{ maxWidth: viewport === "desktop" ? "100%" : "clamp(220px, 46%, 560px)" }}
      >
        <img
          ref={imgRef}
          src={image.src}
          alt={`The page Blot read, on ${viewport === "desktop" ? "a desktop" : "a phone"}`}
          className="w-full block"
          onLoad={(e) => setRenderedWidth(e.currentTarget.clientWidth)}
        />
        {activeSection > 0 && scale > 0 && (
          <div
            className="absolute left-0 right-0 border-y-2 border-plum bg-plum/10 pointer-events-none transition-all"
            style={{ top: (activeSection - 1) * sectionHeight * scale, height: sectionHeight * scale }}
            aria-hidden="true"
          />
        )}
      </div>
      {truncated && (
        <p className="px-3 py-2 text-center text-[11px] text-slate">
          This page is longer than the capture. Blot read what is shown here.
        </p>
      )}
    </div>
  );
}
